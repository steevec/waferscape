// Waferscape — règlages d'analyse d'un projet : le fichier .waferscape.json à sa racine.
//
//   {
//     "name": "Ma boutique",                       // nom affiché (sinon : package.json, composer.json, dossier)
//     "exclude": ["generated/**", "*.pb.go"],     // chemins à ignorer, avec * ** et ?
//     "maxLinks": 4000,                            // plafond de liens dessinés (2 000 par défaut)
//     "gitignore": false,                          // montrer aussi ce que le .gitignore écarte
//     "rules": [                                   // appliquées dans l'ordre ; premier règlage d'un champ emporté
//       { "path": "app/Api/**", "layer": "server", "kind": "routes", "module": "api" },
//       { "path": "legacy/*.php", "module": "legacy" }
//     ]
//   }
//
// Un motif sans « / » porte sur le nom (écriture complète : voir motif() plus bas). Une clé inconnue ou une valeur hors vocabulaire
// est refusée avec son nom : un réglage qui ne fait rien est pire que pas de réglage.

import fs from 'node:fs';
import path from 'node:path';

export const COUCHES = ['interface', 'front', 'server', 'data', 'database'];
export const GENRES = ['entry', 'page', 'component', 'style', 'class', 'functions', 'routes', 'test', 'model', 'table'];
export const LIENS_MAX = 2000;

// Un nombre écrit à la française (1 796), d'une espace ordinaire : la console n'a pas toujours le
// glyphe de l'espace fine insécable que rend toLocaleString.
export const nombre = (n) => n.toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ');

export class ErreurConfig extends Error {
  constructor(message) { super(message); this.name = 'ErreurConfig'; }
}

// Motif avec * ** ? -> expression régulière (insensible à la casse : les chemins le sont sous Windows).
// Comme dans un .gitignore : « **/ » vaut zéro dossier ou plus, « / » ou « ./ » en tête ancre à la
// racine, « / » final ne désigne que des dossiers (et donc tout ce qu'ils contiennent).
// « \ » vaut « / » (chemin écrit à la façon de Windows) : les chemins analysés n'ont que des « / ».
export function motif(modele) {
  const droit = modele.replace(/\\/g, '/');
  const corps = droit.replace(/^(?:\.?\/)+/, ''), texte = corps.replace(/\/+$/, '');
  if (!texte || texte === '.') throw new ErreurConfig(`.waferscape.json : le motif « ${modele} » ne désigne aucun chemin.`);
  let source = '^';
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (c === '*' && texte[i + 1] === '*') {
      if (texte[i + 2] === '/' && (i === 0 || texte[i - 1] === '/')) { source += '(?:[\\s\\S]*/)?'; i += 2; }
      else { source += '[\\s\\S]*'; i++; }
    } else if (c === '*') source += '[^/]*';
    else if (c === '?') source += '[^/]';
    else source += /[\\^$.*+?()[\]{}|]/.test(c) ? '\\' + c : c;
  }
  const re = new RegExp(source + '$', 'i');
  re.parNom = corps === droit && !texte.includes('/');
  re.dossier = corps.endsWith('/');
  // Un chemin écrit en toutes lettres (« app/Api », « /generated ») désigne aussi le contenu du dossier.
  re.contenu = re.dossier || (!re.parNom && !/[*?]/.test(texte));
  return re;
}

// Un motif porte-t-il sur ce chemin relatif ? Sans « / », il porte sur le nom (« *.pb.go »). Un dossier
// se donne avec sa barre finale (« src/gen/ »), ce qui le distingue d'un fichier.
export function correspond(chemin, re) {
  const estDossier = chemin.endsWith('/'), net = estDossier ? chemin.slice(0, -1) : chemin;
  const porte = (c) => re.test(c) || (re.parNom && re.test(c.slice(c.lastIndexOf('/') + 1)));
  if ((!re.dossier || estDossier) && porte(net)) return true;
  if (re.contenu) for (let i = net.indexOf('/'); i > 0; i = net.indexOf('/', i + 1)) if (porte(net.slice(0, i))) return true;
  return false;
}

// Nom du projet : réglage, puis package.json ou composer.json, puis nom du dossier.
function nomDuProjet(racine, reglage) {
  if (reglage) return reglage;
  for (const [fichier, cle] of [['package.json', 'name'], ['composer.json', 'name'], ['pyproject.toml', null]]) {
    let texte;
    try { texte = fs.readFileSync(path.join(racine, fichier), 'utf8'); } catch { continue; }
    if (!cle) { const m = /^name\s*=\s*["']([^"']+)["']/m.exec(texte); if (m) return m[1]; continue; }
    try { const p = JSON.parse(texte); if (typeof p[cle] === 'string' && p[cle].trim()) return p[cle].trim(); } catch { /* illisible : nom du dossier */ }
  }
  return path.basename(racine) || racine;
}

// Ce que dit JSON.parse (moteur V8 de Node), en français ; une cause inconnue reste telle quelle.
const CAUSES_JSON = [
  [/^Unexpected end of JSON input/, `le texte s'arrête avant la fin`],
  [/^Unterminated string/, `une chaîne n'est pas fermée`],
  [/^Bad escaped character/, `« \\ » suivi de ce caractère n'est pas permis (dans un chemin, écrire « / »)`],
  [/^Expected double-quoted property name|^Expected property name/, `un nom de propriété (entre guillemets) ou une accolade fermante est attendu ici`],
  [/^Expected ',' or '}' after property value/, `une virgule ou une accolade fermante est attendue après cette valeur`],
  [/^Expected ':' after property name/, `deux-points sont attendus après ce nom`],
  [/^Unexpected non-whitespace character after JSON/, `du texte suit la fin de l'objet`],
  [/^Unexpected (?:token|number|identifier)/, `caractère inattendu ici`],
];
const causeJson = (message) => CAUSES_JSON.find(([re]) => re.test(message))?.[1] || message;

// Lit et contrôle .waferscape.json. Rend { nom, exclus, maxLinks, gitignore, regles, fichier }.
export function lireConfig(racine) {
  const fichier = path.join(racine, '.waferscape.json');
  let brut;
  try { brut = fs.readFileSync(fichier, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw new ErreurConfig(`.waferscape.json est illisible (${e.code}).`); return { nom: nomDuProjet(racine), exclus: [], maxLinks: LIENS_MAX, gitignore: true, regles: [], fichier: null }; }
  brut = brut.charCodeAt(0) === 0xfeff ? brut.slice(1) : brut;
  let doc;
  try { doc = JSON.parse(brut); } catch (e) {
    // L'erreur est située là où JSON.parse s'est arrêté ; sans position (texte coupé), à la fin du fichier.
    const avant = brut.slice(0, Number(/position (\d+)/.exec(e.message)?.[1] ?? brut.length));
    const ligne = (avant.match(/\n/g) || []).length + 1, colonne = avant.length - avant.lastIndexOf('\n');
    throw new ErreurConfig(`.waferscape.json n'est pas du JSON valide (ligne ${ligne}, colonne ${colonne}) : ${causeJson(e.message)}`);
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new ErreurConfig('.waferscape.json doit contenir un objet { … }.');
  for (const cle of Object.keys(doc)) if (!['name', 'exclude', 'maxLinks', 'gitignore', 'rules'].includes(cle)) throw new ErreurConfig(`.waferscape.json : clé « ${cle} » inconnue. Reconnues : name, exclude, maxLinks, gitignore, rules.`);
  if (doc.name !== undefined && (typeof doc.name !== 'string' || !doc.name.trim())) throw new ErreurConfig('.waferscape.json : « name » doit être un nom.');
  if (doc.exclude !== undefined && !(Array.isArray(doc.exclude) && doc.exclude.every((m) => typeof m === 'string' && m))) throw new ErreurConfig('.waferscape.json : « exclude » doit être une liste de motifs de chemin.');
  if (doc.maxLinks !== undefined && !(Number.isInteger(doc.maxLinks) && doc.maxLinks >= 0)) throw new ErreurConfig('.waferscape.json : « maxLinks » doit être un nombre entier positif.');
  if (doc.gitignore !== undefined && typeof doc.gitignore !== 'boolean') throw new ErreurConfig('.waferscape.json : « gitignore » doit être true ou false.');
  if (doc.rules !== undefined && !Array.isArray(doc.rules)) throw new ErreurConfig('.waferscape.json : « rules » doit être une liste.');
  const regles = (doc.rules || []).map((r, i) => {
    const ou = `règle ${i + 1} de « rules »`;
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw new ErreurConfig(`.waferscape.json : ${ou} doit être un objet.`);
    for (const cle of Object.keys(r)) if (!['path', 'layer', 'module', 'kind'].includes(cle)) throw new ErreurConfig(`.waferscape.json : ${ou}, clé « ${cle} » inconnue. Reconnues : path, layer, module, kind.`);
    if (typeof r.path !== 'string' || !r.path) throw new ErreurConfig(`.waferscape.json : ${ou}, « path » doit être un motif de chemin.`);
    if (r.layer !== undefined && !COUCHES.includes(r.layer)) throw new ErreurConfig(`.waferscape.json : ${ou}, couche « ${r.layer} » inconnue. Couches : ${COUCHES.join(', ')}.`);
    if (r.kind !== undefined && !GENRES.includes(r.kind)) throw new ErreurConfig(`.waferscape.json : ${ou}, genre « ${r.kind} » inconnu. Genres : ${GENRES.join(', ')}.`);
    if (r.module !== undefined && (typeof r.module !== 'string' || !r.module.trim())) throw new ErreurConfig(`.waferscape.json : ${ou}, « module » doit être un nom.`);
    return { motif: motif(r.path), layer: r.layer, module: r.module?.trim(), kind: r.kind };
  });
  return {
    nom: nomDuProjet(racine, doc.name?.trim()),
    exclus: (doc.exclude || []).map(motif),
    maxLinks: doc.maxLinks ?? LIENS_MAX,
    gitignore: doc.gitignore ?? true,
    regles,
    fichier,
  };
}
