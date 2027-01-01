// Waferscape — du relevé de chaque fichier à la ville.
//
// Entrée : les fichiers d'un projet et ce que scan.js y a relevé. Sortie : le modèle lu par la
// visionneuse (format « waferscape/0 », voir demo/generate-demo.js) : pour chaque fichier une couche,
// un genre, un module, une taille, une complexité de 0 à 1 et des traits ; pour chaque table citée un
// bâtiment sur le disque central ; un lien par paire d'éléments qui dépendent l'un de l'autre.
//
// Promesses tenues à la visionneuse, quel que soit le projet analysé : `features` toujours présent,
// `modules` couvre tous les éléments, identifiants uniques, complexité entre 0 et 1, liens entre
// identifiants existants, et l'élément d'entrée en tête (le cœur de la ville est le premier élément
// de la couche « interface » — viewer/layout.js).

import fs from 'node:fs';
import path from 'node:path';
import { langue } from '../viewer/langue.js';
import { liensDessines } from '../viewer/plafond.js';
import { regrouper } from '../viewer/regroupement.js';
import { COUCHES, correspond, nombre } from './config.js';
import { classer, moduleDe, repartirRacine, MODULE_RACINE, coteBibliotheque } from './classer.js';
import { construireLiens } from './liens.js';
import { lirePaquets } from './paquets.js';
import { EXTENSIONS } from './scan.js';
import { LANGAGES } from './langages/index.js';

export const FORMAT = 'waferscape/0';

// La page d'entrée du projet, par ordre de préférence, la plus proche de la racine d'abord.
const ENTREES = ['index.html', 'index.htm', 'index.php', 'index.vue', 'index.jsx', 'index.tsx', 'index.js', 'index.ts', 'app.py', 'main.py', 'manage.py', 'wsgi.py', 'app.js', 'server.js', 'main.js'];
// Un nom de table cité qui est un mot du langage n'est pas une table.
const MOTS_SQL = new Set('select from where insert update delete into values set join left right inner outer on as and or not null order group by having limit offset union all distinct case when then else end create alter drop table index primary key foreign references default unique constraint engine charset collate text varchar int integer bigint boolean datetime timestamp true false unknown exists in is like between truncate rename add column if begin commit rollback transaction with recursive using natural cross full count sum avg min max coalesce cast concat now dual'.split(' '));
// Complexité : le nombre de décisions d'un fichier, en échelle logarithmique — 20 donnent 0,46,
// 200 donnent 0,80, 600 et plus donnent 1. La densité de branchements par ligne ne distingue rien
// (mesuré sur waferscape le 16/12/2026 : de 0,47 à 0,82 pour tous les fichiers).
const SEUIL = 601;

// Clé qui identifie un projet servi : son chemin absolu normalisé (deux projets différents ne se
// partagent pas un port occupé par un Waferscape déjà lancé).
export function cleDuProjet(racine) {
  const c = path.resolve(racine).replace(/\\/g, '/').replace(/\/+$/, '') || '/';
  return process.platform === 'win32' ? c.toLowerCase() : c;
}

// Penchant d'un projet pour un JavaScript sans indice : navigateur s'il déclare une bibliothèque
// d'interface dans package.json, serveur s'il a un package.json sans aucune, navigateur sinon.
function priorProjet(racine) {
  let p;
  try { p = JSON.parse(fs.readFileSync(path.join(racine, 'package.json'), 'utf8')); } catch { return 'front'; }
  const noms = Object.keys({ ...p.dependencies, ...p.devDependencies, ...p.peerDependencies });
  return noms.some((n) => coteBibliotheque(n) === 'front') ? 'front' : 'server';
}

// JSON avec commentaires et virgules finales, comme le lit TypeScript. Les chaînes sont reconnues
// d'abord : « "@/*" » suivi de « "**/*.ts" » ne fait pas un commentaire.
function lireJsonc(chemin) {
  const texte = fs.readFileSync(chemin, 'utf8').replace(/^\uFEFF/, '')
    .replace(/("(?:\\.|[^"\\])*")|\/\/.*|\/\*[\s\S]*?\*\//g, (tout, chaine) => chaine || ' ')
    .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (tout, chaine) => chaine || '');
  return JSON.parse(texte);
}

// « paths », « baseUrl » et « verbatimModuleSyntax » d'un tsconfig et de ceux qu'il étend (chemins relatifs seulement, sans
// sortir du projet ; le fichier qui étend l'emporte). Chaque valeur garde le dossier, relatif à la
// racine, du fichier qui la déclare : c'est de là qu'elle se lit.
function optionsChemins(racine, fichier, profondeur = 0) {
  let doc;
  try { doc = lireJsonc(path.join(racine, fichier)); } catch { return {}; }
  const dossier = path.posix.dirname(fichier), trouve = {};
  for (const parent of [doc?.extends ?? []].flat()) {
    if (profondeur >= 5 || typeof parent !== 'string' || !/^\.\.?[\\/]/.test(parent)) continue;
    let cible = path.posix.join(dossier, parent.replace(/\\/g, '/'));
    if (cible === '..' || cible.startsWith('../')) continue;
    if (!cible.endsWith('.json')) cible += '.json';
    Object.assign(trouve, optionsChemins(racine, cible, profondeur + 1));
  }
  const { baseUrl, paths, verbatimModuleSyntax } = doc?.compilerOptions || {};
  if (typeof verbatimModuleSyntax === 'boolean') trouve.verbatim = verbatimModuleSyntax;
  if (typeof baseUrl === 'string') trouve.base = path.posix.join(dossier, baseUrl.replace(/\\/g, '/'));
  if (paths && typeof paths === 'object') Object.assign(trouve, { paths, dossier });
  return trouve;
}

// Un tsconfig et ceux que ses « references » désignent (Vite : tsconfig.app.json), sans sortir du
// projet : chaque référence est un fichier .json ou un dossier qui contient un tsconfig.json.
function avecReferences(racine, fichier, profondeur = 0, vus = new Set()) {
  if (vus.has(fichier)) return vus;
  let doc;
  try { doc = lireJsonc(path.join(racine, fichier)); } catch { return vus; }
  vus.add(fichier);
  for (const ref of [doc?.references ?? []].flat()) {
    const chemin = ref?.path;
    if (profondeur >= 3 || typeof chemin !== 'string' || /^([a-z]:|[\\/])/i.test(chemin)) continue;
    let cible = path.posix.join(path.posix.dirname(fichier), chemin.replace(/\\/g, '/'));
    if (cible === '..' || cible.startsWith('../')) continue;
    if (!cible.endsWith('.json')) cible = path.posix.join(cible, 'tsconfig.json');
    avecReferences(racine, cible, profondeur + 1, vus);
  }
  return vus;
}

// Alias d'importation de tsconfig.json (et de ses références) ou jsconfig.json (« paths ») :
// [préfixe, [dossiers de départ], portée]. La portée est le dossier du tsconfig référencé : deux
// paquets peuvent donner au même préfixe un sens différent. « @/ » et « ~/ » désignent src/ tant que
// rien ne les déclare (Vite et Nuxt les posent souvent dans leur propre configuration).
function aliasTypescript(racine) {
  let alias = [];
  for (const principal of ['tsconfig.json', 'jsconfig.json']) {
    const parCle = new Map();
    for (const fichier of avecReferences(racine, principal)) {
      const { paths = {}, base, dossier } = optionsChemins(racine, fichier);
      const portee = fichier.slice(0, fichier.lastIndexOf('/') + 1);
      for (const [motif, cibles] of Object.entries(paths)) {
        const i = motif.indexOf('*');
        if (!Array.isArray(cibles)) continue;
        const prefixe = i < 0 ? motif : motif.slice(0, i);
        const cle = JSON.stringify([portee, prefixe]);
        if (!parCle.has(cle)) parCle.set(cle, [prefixe, [], portee]);
        const departs = parCle.get(cle)[1];
        for (const c of cibles) {
          if (typeof c !== 'string') continue;
          let depart = path.posix.join(base ?? dossier, (c.indexOf('*') < 0 ? c : c.slice(0, c.indexOf('*'))).replace(/\\/g, '/'));
          if (depart === '.' || depart === './') depart = '';
          if (!departs.includes(depart)) departs.push(depart);
        }
      }
    }
    if (parCle.size) { alias = [...parCle.values()]; break; }
  }
  for (const prefixe of ['@/', '~/']) {
    if (!alias.some(([p, , portee]) => !portee && p && prefixe.startsWith(p))) alias.push([prefixe, ['src/', ''], '']);
  }
  // Le préfixe le plus long l’emporte, comme chez TypeScript (« * » ne doit pas masquer « @/* »).
  return alias.sort((a, b) => b[0].length - a[0].length);
}

// Où « verbatimModuleSyntax » est actif : dossier de chaque tsconfig lu → vrai ou faux. Plusieurs tsconfig d'un même
// dossier (Vite : tsconfig.json, tsconfig.app.json, tsconfig.node.json) : un seul qui l'active suffit.
function importsVerbatim(racine) {
  const parDossier = new Map();
  for (const fichier of avecReferences(racine, 'tsconfig.json')) {
    const portee = fichier.slice(0, fichier.lastIndexOf('/') + 1);
    parDossier.set(portee, !!parDossier.get(portee) || !!optionsChemins(racine, fichier).verbatim);
  }
  return parDossier;
}

// Complexité de 0 à 1 : décisions d'un fichier (branchements ; balises d'une page, règles d'une
// feuille, instructions d'un script SQL) en échelle logarithmique.
function complexite(r) {
  const e = r.e;
  const n = r.langue === 'html' ? e.balises || 0 : r.langue === 'css' ? e.regles || 0 : r.langue === 'sql' ? e.instructions || 0 : e.branchements || 0;
  return Math.min(1, Math.log(1 + n) / Math.log(SEUIL));
}

// Ce que la ville montre d'un élément (hauteurs, variantes de bâtiment dans viewer/variants.js).
function traits(r) {
  const e = r.e;
  switch (r.role?.kind ?? r.kind) {
    case 'entry': return { pages: e.pages || 0, scripts: (e.scripts || []).length, styles: (e.styles || []).length };
    case 'page': case 'component': return { fetch: e.fetch || 0, events: e.evenements || 0, dom: e.dom || 0 };
    case 'class': return { externalCalls: e.externes || 0, sql: e.sql || 0, methods: e.methodes || 0 };
    case 'routes': return { routes: e.routes || 0 };
    case 'model': return { sql: e.sql || e.instructions || 0, tables: (e.citations || []).length };
    case 'functions': return { functions: e.fonctions || 0 };
    case 'test': return { tests: e.tests || 0 };
    default: return {};
  }
}

// Adresses que sert un fichier, pour la recherche et la fiche de la visionneuse (`features.routes` n'en donne que le
// nombre). Même tri que les liens http (liens.js) : un test monte un faux serveur, un client du navigateur appelle des
// adresses sans les servir. Mesuré le 25/12/2026 sur 2 490 éléments : 350 adresses, 27 au plus dans un fichier ; le
// plafond ne sert qu'à borner un fichier hors norme.
const MAX_ADRESSES = 500, LONGUEUR_ADRESSE = 200;
function adresses(r) {
  if (!r.e.chemins || r.kind === 'test' || r.role?.kind === 'test' || (r.role?.layer ?? r.layer) === 'front') return null;
  const liste = [...new Set(r.e.chemins)].filter((c) => c.length <= LONGUEUR_ADRESSE).slice(0, MAX_ADRESSES);
  return liste.length ? liste : null;
}

// La première page réutilise le modèle du terminal, parfois dans une autre langue.
// Garder les traductions hors du JSON et les libérer avec le bilan.
const traductions = new WeakMap();
export function analysePour(analysis, cible) {
  const messages = traductions.get(analysis)?.[cible];
  return messages ? { ...analysis, ...messages } : analysis;
}

// Le code dont le langage n'est pas lu : trois langages nommés au plus, le reste additionné.
function phraseNonLus(cible, nonLus) {
  const tries = Object.entries(nonLus).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  if (!tries.length) return '';
  const total = tries.reduce((s, [, n]) => s + n, 0), fr = cible === 'fr';
  if (tries.length === 1) {
    const [nom] = tries[0];
    return fr
      ? `${nombre(total, cible)} ${total > 1 ? `fichiers ${nom} non dessinés` : `fichier ${nom} non dessiné`} : Waferscape ne lit pas ce langage.`
      : `${nombre(total, cible)} ${nom} ${total > 1 ? 'files' : 'file'} not drawn: Waferscape does not read this language.`;
  }
  const detail = tries.slice(0, 3).map(([nom, n]) => `${nom} (${nombre(n, cible)})`);
  const reste = tries.slice(3).reduce((s, [, n]) => s + n, 0);
  if (reste) detail.push(`${fr ? 'autres' : 'other'} (${nombre(reste, cible)})`);
  return fr
    ? `${nombre(total, cible)} fichiers non dessinés, dans des langages que Waferscape ne lit pas : ${detail.join(', ')}.`
    : `${nombre(total, cible)} files not drawn, in languages Waferscape does not read: ${detail.join(', ')}.`;
}

function messagesDe(cible, { fichiers, coupes, regroupe, plafond, ignorees, compteurs, limites, vide }) {
  const notes = [], nonLus = phraseNonLus(cible, compteurs.nonLus || {});
  // En tête : c'est ce qui manque le plus à la ville. Une ville vide le dit déjà dans `empty`.
  if (nonLus && !vide) notes.push(nonLus);
  const dire = (n, un, plusieurs) => `${nombre(n, cible)} ${(cible === 'fr' ? n > 1 : n !== 1) ? plusieurs : un}`;
  const copies = compteurs.bibliotheques || [];
  if (copies.length) {
    const noms = [...new Set(copies)].sort().join(', ');
    notes.push(cible === 'fr'
      ? `${dire(copies.length, 'dossier de bibliothèque écarté', 'dossiers de bibliothèques écartés')} (${noms}). Pour afficher les bibliothèques, ajoute "includeLibraries": true dans .waferscape.json.`
      : `${dire(copies.length, 'library folder skipped', 'library folders skipped')} (${noms}). To show libraries, set "includeLibraries": true in .waferscape.json.`);
  }
  if (cible === 'fr') {
    if (coupes) notes.push(`${regroupe ? dire(coupes, 'lien entre bâtiments non dessiné', 'liens entre bâtiments non dessinés') : dire(coupes, 'lien non dessiné', 'liens non dessinés')} (plafond de ${nombre(plafond, cible)}). Lever le plafond : "maxLinks" dans .waferscape.json.`);
    if (ignorees) notes.push(`${dire(ignorees, 'table lue une seule fois non dessinée', 'tables lues une seule fois non dessinées')}.`);
    if (compteurs.limite) notes.push(`Parcours arrêté à ${dire(fichiers, 'fichier', 'fichiers')} : ${dire(compteurs.limite, 'fichier ou dossier de plus non lu', 'fichiers ou dossiers de plus non lus')}.`);
    if (compteurs.gitignore) notes.push(`${dire(compteurs.gitignore, 'fichier ignoré', 'fichiers ignorés')} par le .gitignore du projet.`);
    if (compteurs.dossiersGit) notes.push(`${dire(compteurs.dossiersGit, 'dossier non parcouru', 'dossiers non parcourus')} : git n'y garde aucun fichier.`);
    if (compteurs.gros) notes.push(`${dire(compteurs.gros, 'fichier de plus de 2 Mo ignoré', 'fichiers de plus de 2 Mo ignorés')}.`);
    if (compteurs.compres) notes.push(`${dire(compteurs.compres, 'fichier compressé (*.min.js, bundle) ignoré', 'fichiers compressés (*.min.js, bundles) ignorés')}.`);
    if (compteurs.generes) notes.push(`${dire(compteurs.generes, 'fichier généré par un outil ignoré', 'fichiers générés par un outil ignorés')}.`);
    if (compteurs.dossiersIllisibles) notes.push(`${dire(compteurs.dossiersIllisibles, 'dossier inaccessible', 'dossiers inaccessibles')}.`);
    if (limites.illisibles) notes.push(`${dire(limites.illisibles, 'fichier illisible', 'fichiers illisibles')}.`);
    if (limites.cacheBloque) notes.push('Cache non écrit : le dossier .waferscape-cache n\'est pas inscriptible, chaque lancement relira tout.');
  } else {
    if (coupes) notes.push(`${regroupe ? dire(coupes, 'link between buildings not drawn', 'links between buildings not drawn') : dire(coupes, 'link not drawn', 'links not drawn')} (limit: ${nombre(plafond, cible)}). Raise "maxLinks" in .waferscape.json to show more.`);
    if (ignorees) notes.push(`${dire(ignorees, 'table read only once omitted', 'tables read only once omitted')}.`);
    if (compteurs.limite) notes.push(`Scan stopped at ${dire(fichiers, 'file', 'files')}: ${dire(compteurs.limite, 'additional file or folder skipped', 'additional files or folders skipped')}.`);
    if (compteurs.gitignore) notes.push(`${dire(compteurs.gitignore, 'file ignored', 'files ignored')} by the project’s .gitignore.`);
    if (compteurs.dossiersGit) notes.push(`${dire(compteurs.dossiersGit, 'folder', 'folders')} not scanned: git keeps no files there.`);
    if (compteurs.gros) notes.push(`${dire(compteurs.gros, 'file over 2 MB skipped', 'files over 2 MB skipped')}.`);
    if (compteurs.compres) notes.push(`${dire(compteurs.compres, 'minified or bundled file skipped', 'minified or bundled files skipped')}.`);
    if (compteurs.generes) notes.push(`${dire(compteurs.generes, 'tool-generated file skipped', 'tool-generated files skipped')}.`);
    if (compteurs.dossiersIllisibles) notes.push(`${dire(compteurs.dossiersIllisibles, 'inaccessible folder', 'inaccessible folders')}.`);
    if (limites.illisibles) notes.push(`${dire(limites.illisibles, 'unreadable file', 'unreadable files')}.`);
    if (limites.cacheBloque) notes.push('Cannot write to .waferscape-cache. Every run will read all files again.');
  }
  const messages = notes.length ? { limits: notes } : {};
  if (vide) {
    if (compteurs.dossiersIllisibles) {
      const raison = cible === 'fr'
        ? 'Aucun fichier à dessiner dans la partie accessible du projet.'
        : 'No files to draw in the accessible part of the project.';
      messages.empty = nonLus ? `${raison} ${nonLus}` : raison;
      return messages;
    }
    const extensions = Object.keys(EXTENSIONS).map((x) => '.' + x).join(', ');
    const suite = nonLus ? nonLus + ' ' : '';
    messages.empty = cible === 'fr'
      ? `Rien à dessiner : aucun fichier à lire dans ce dossier. ${suite}Waferscape n'ouvre que les fichiers ${extensions}.`
      : `Nothing to draw: no supported files in this folder. ${suite}Waferscape reads only ${extensions}.`;
  }
  return messages;
}

// Deux modules égaux à la casse près n'en font qu'un : l'étiquette du secteur est en capitales, ils s'y
// liraient pareil (kanboard, 23/12/2026 : classes dans Analytic, gabarits dans analytic). La graphie
// gardée est celle d'une règle de .waferscape.json, sinon la plus fréquente ; « racine » reste tel quel,
// c'est aussi le secteur des tables sans module.
function unirModules(recs) {
  const parCle = new Map();
  for (const r of recs) {
    const cle = r.module.toLowerCase();
    if (!parCle.has(cle)) parCle.set(cle, new Map());
    const graphies = parCle.get(cle), g = graphies.get(r.module) || { fichiers: 0, impose: false };
    g.fichiers++;
    g.impose ||= r.moduleImpose;
    graphies.set(r.module, g);
  }
  const retenue = new Map([...parCle].map(([cle, graphies]) => [cle, cle === MODULE_RACINE ? MODULE_RACINE
    : [...graphies].sort(([a, x], [b, y]) => y.impose - x.impose || y.fichiers - x.fichiers || (a < b ? -1 : 1))[0][0]]));
  for (const r of recs) { r.module = retenue.get(r.module.toLowerCase()); delete r.moduleImpose; }
}

// fichiers : ceux de lister() ; extraits : Map chemin -> relevé (un fichier sans relevé est vide ou
// binaire) ; config : celui de lireConfig(). Rend le modèle complet, `project.key` et `analysis` compris.
export function construireModele({ racine, fichiers, extraits, config, compteurs = {}, meta = {}, limites = {} }) {

  // 1. La place de chaque fichier : devinette de classer.js, puis règles de .waferscape.json
  //    (appliquées dans l'ordre ; le premier réglage d'un champ emporté).
  const recs = [], prior = priorProjet(racine);
  for (const f of fichiers) {
    const e = extraits.get(f.chemin);
    if (!e) continue;
    const r = { chemin: f.chemin, langue: f.langue, e, ...classer(f.chemin, f.langue, e, prior), module: moduleDe(f.chemin, f.langue) };
    const pris = {};
    for (const re of config.regles) {
      if (!correspond(f.chemin, re.motif)) continue;
      for (const champ of ['layer', 'module', 'kind']) if (re[champ] && !pris[champ]) {
        // Une règle « entry » désigne le cœur : le genre deviné reste, c'est le rôle du fichier (étape 2).
        if (re[champ] === 'entry') r.coeur = true; else r[champ] = re[champ];
        pris[champ] = true;
      }
    }
    if (r.kind === 'table') r.kind = 'model';
    if (pris.layer) r.hesite = false;
    r.moduleImpose = !!pris.module;
    recs.push(r);
  }
  recs.sort((a, b) => (a.chemin < b.chemin ? -1 : 1));
  repartirRacine(recs);
  unirModules(recs);
  // Un JavaScript sans indice (ni dossier parlant, ni import qui tranche) suit la majorité de son module.
  const voix = new Map();
  for (const r of recs) if (!r.hesite && !LANGAGES.get(r.langue)?.sansVoix && (r.layer === 'front' || r.layer === 'server')) voix.set(r.module, (voix.get(r.module) || 0) + (r.layer === 'server' ? 1 : -1));
  for (const r of recs) {
    if (!r.hesite) continue;
    const v = voix.get(r.module) || 0;
    r.layer = v ? (v > 0 ? 'server' : 'front') : prior;
    if (r.layer === 'server' && (r.kind === 'page' || r.kind === 'component')) r.kind = 'functions';
    delete r.hesite;
  }

  // 2. Le cœur de la ville : la page d'entrée, en tête des éléments. Un serveur ou un script peut y tenir
  //    lieu de page : il prend la place (couche « interface », genre « entry ») et `role` garde ce qu'il
  //    est vraiment, pour ses traits, ses liens HTTP (liens.js) et sa fiche. Une page n'a pas de `role`.
  let entree = recs.find((r) => r.coeur) || null;
  if (!entree) {
    // Les pages d'abord ; à défaut, l'entrée que nomme un langage de langages/ (Program.cs, main.dart).
    for (const noms of [ENTREES, [...LANGAGES.values()].flatMap((l) => l.entrees || [])]) {
      let cle = Infinity;
      for (const r of recs) {
        const rang = noms.indexOf(r.chemin.slice(r.chemin.lastIndexOf('/') + 1).toLowerCase());
        if (rang < 0 || r.kind === 'test' || r.layer === 'database') continue;
        const c = r.chemin.split('/').length * 100 + rang;
        if (c < cle) { entree = r; cle = c; }
      }
      if (entree) break;
    }
  }
  for (const r of recs) if (r.coeur && r !== entree) r.kind = 'entry';
  if (entree) {
    if (entree.layer !== 'interface') entree.role = { layer: entree.layer, kind: entree.kind };
    entree.layer = 'interface'; entree.kind = 'entry';
    recs.splice(recs.indexOf(entree), 1); recs.unshift(entree);
  }

  // 3. Tables déclarées en SQL ou par un ORM, ou citées assez pour exister.
  const django = new Map(), doctrine = new Map();
  for (const r of recs) if (r.kind !== 'test') {
    for (const [alias, nom] of r.e.django || []) django.set(alias, nom.toLowerCase());
    for (const [classe, nom] of r.e.doctrine || []) doctrine.set(classe, nom);
  }
  const tables = new Map();
  const table = (nom, r) => {
    const cle = nom.toLowerCase();
    let t = tables.get(cle);
    if (!t) tables.set(cle, t = { nom, fichier: r.chemin, colonnes: 0, cles: 0, fks: [], lecteurs: new Set(), ecritures: 0, jointes: 0, creee: false, parModule: {} });
    t.parModule[r.module] = (t.parModule[r.module] || 0) + 1;
    return t;
  };
  for (const r of recs) {
    // Un fichier de test crée ou cite des tables pour ses exemples : il ne fait exister aucune
    // (sans cette règle, les jeux d'essai de Waferscape lui dessinaient une table « produits »).
    if (r.kind === 'test') continue;
    for (const [nom, colonnes, cles] of r.e.tables || []) Object.assign(table(nom, r), { nom, creee: true, fichier: r.chemin, colonnes, cles });
    for (const [nom, lue, ecrite, jointe] of r.e.citations || []) {
      // DROP seul reste une citation pour les liens, sans entrer dans le bilan des lectures.
      if (!lue && !ecrite && !jointe) continue;
      if (!/^[a-z_]\w*$/i.test(nom)) continue;
      const t = table(nom, r);
      if (lue) t.lecteurs.add(r.chemin);
      t.ecritures += ecrite; t.jointes += jointe;
    }
    for (const [i, [de, vers]] of (r.e.fks || []).entries()) {
      // Une classe Doctrine inconnue ne désigne pas une table SQL homonyme.
      let cible = vers;
      if (i >= r.e.debutFkDjango) cible = django.get(vers) || vers;
      if (i >= r.e.debutFkDoctrine) cible = doctrine.get(vers);
      if (!cible) continue;
      table(de, r).fks.push([de, cible]);
    }
  }
  // Un mot du langage seulement lu (« FROM dual ») n'est pas une table ; créé, écrit ou joint, si :
  // « transaction » ou « count » sont aussi de vrais noms de tables.
  for (const [cle, t] of tables) if (MOTS_SQL.has(cle) && !t.creee && !t.ecritures && !t.jointes && !t.fks.length) tables.delete(cle);
  const gardees = [...tables.values()].filter((t) => t.creee || t.ecritures || t.jointes || t.lecteurs.size >= 2);
  const ignorees = tables.size - gardees.length;
  const nomsModules = new Map(recs.map((r) => [r.module.toLowerCase(), r.module]));
  for (const t of gardees) {
    let module = nomsModules.get(t.nom.split('_')[0].toLowerCase()) || '';
    if (!module) { let max = 0; for (const [m, n] of Object.entries(t.parModule)) if (n > max) { max = n; module = m; } }
    t.module = module || MODULE_RACINE;
  }

  // 4. Éléments et liens.
  recs.forEach((r, i) => { r.n = i; });
  gardees.forEach((t, i) => { t.n = recs.length + i; });
  // Les liens résolvent les montages de routeurs avant la lecture des adresses et des compteurs.
  const { liens } = construireLiens({ racine, recs, tables: gardees, aliasTs: aliasTypescript(racine), verbatim: importsVerbatim(racine), paquets: lirePaquets(racine, recs.map((r) => r.chemin)), initsPy: fichiers.map((f) => f.chemin).filter((c) => /(^|\/)__init__\.py$/.test(c)) });
  const arrondi = (x) => Math.round(x * 100) / 100;
  const nomDe = (c) => c.slice(c.lastIndexOf('/') + 1);
  const avecAdresses = (el, r) => { const routes = adresses(r); if (routes) el.routes = routes; return el; };
  const elements = recs.map((r) => avecAdresses({ id: 'e' + r.n, name: nomDe(r.chemin), path: r.chemin, layer: r.layer, module: r.module, kind: r.kind, ...(r.role && { role: r.role }), lines: r.e.lignes || 0, complexity: arrondi(complexite(r)), features: traits(r) }, r));
  for (const t of gardees) elements.push({ id: 'e' + t.n, name: t.nom, path: t.fichier, layer: 'database', module: t.module, kind: 'table', lines: t.colonnes, complexity: Math.max(0.05, arrondi(Math.min(1, t.colonnes / 32))), features: { columns: t.colonnes, foreignKeys: new Set(t.fks.map((p) => p.join('>'))).size, rows: 0 } });

  // 5. Ce que la ville ne montre pas.
  const comptes = new Map();
  for (const el of elements) comptes.set(el.module, (comptes.get(el.module) || 0) + 1);
  const modules = [...comptes.keys()].sort((a, b) => comptes.get(b) - comptes.get(a) || (a < b ? -1 : 1));
  const modele = {
    format: FORMAT,
    project: { name: config.nom, root: path.basename(racine) || racine, key: cleDuProjet(racine) },
    layers: COUCHES.filter((c) => elements.some((el) => el.layer === c)),
    modules,
    elements,
    links: liens,
    maxLinks: config.maxLinks,
  };
  // Le plafond s'applique à la ville regroupée : la compter comme la visionneuse la dessinera. Sous le
  // plafond avant regroupement, rien ne peut le dépasser après.
  const ville = liens.length > config.maxLinks ? regrouper(modele) : modele;
  const coupes = ville.links.length - liensDessines(ville).length;
  const analysis = { files: recs.length, tables: gardees.length, links: liens.length };
  const stats = { fichiers: recs.length, coupes, regroupe: !!ville.regroupement, plafond: config.maxLinks, ignorees, compteurs, limites, vide: !elements.length };
  // Plus de code non lu que de code lu : la visionneuse montre alors la première limite sans qu'on déplie rien.
  const nonLus = Object.values(compteurs.nonLus || {}).reduce((s, n) => s + n, 0);
  if (elements.length && nonLus > recs.length) analysis.mostlyUnread = true;
  const messages = { fr: messagesDe('fr', stats), en: messagesDe('en', stats) };
  traductions.set(analysis, messages);
  Object.assign(analysis, messages[langue]);
  for (const [cle, valeur] of Object.entries(meta)) if (valeur !== undefined && valeur !== null) analysis[cle] = valeur;
  return { ...modele, analysis };
}
