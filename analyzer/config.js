// Waferscape — règlages d'analyse d'un projet : le fichier .waferscape.json à sa racine.
//
//   {
//     "name": "Ma boutique",                       // nom affiché (sinon : package.json, composer.json, pyproject.toml, dossier)
//     "exclude": ["generated/**", "*.pb.go"],     // chemins à ignorer, avec * ** et ?
//     "maxLinks": 4000,                            // plafond de liens dessinés (2 000 par défaut)
//     "gitignore": false,                          // montrer aussi ce que le .gitignore écarte
//     "includeLibraries": true,                    // montrer les bibliothèques recopiées
//     "rules": [                                   // appliquées dans l'ordre ; premier règlage d'un champ emporté
//       { "path": "app/Api/**", "layer": "server", "kind": "routes", "module": "api" },
//       { "path": "legacy/*.php", "module": "legacy" }
//     ]
//   }
//
// Un motif sans « / » porte sur le nom (écriture complète : voir motif() plus bas). Une clé inconnue ou une valeur hors vocabulaire
// est refusée avec son nom : un réglage qui ne fait rien est pire que pas de réglage.

import { langue, texte as choisir } from '../viewer/langue.js';
import fs from 'node:fs';
import path from 'node:path';

export const COUCHES = ['interface', 'front', 'server', 'data', 'database'];
export const GENRES = ['entry', 'page', 'component', 'style', 'class', 'functions', 'routes', 'test', 'model', 'table'];
export const LIENS_MAX = 2000;

// En français, utiliser une espace ordinaire (1 796) : la console n'a pas toujours le
// glyphe de l'espace fine insécable que rend toLocaleString.
export const nombre = (n, cible = langue) => n.toLocaleString(cible).replace(/[\u202f\u00a0]/g, ' ');

// Le journal et la réponse HTTP peuvent viser deux langues différentes.
export class ErreurLocalisee extends Error {
  constructor(en, fr) {
    super(choisir(en, fr));
    this.name = new.target.name;
    this.messages = { en, fr };
  }
}
export class ErreurConfig extends ErreurLocalisee {}

// Motif avec * ** ? -> expression régulière (insensible à la casse : les chemins le sont sous Windows).
// Comme dans un .gitignore : « **/ » vaut zéro dossier ou plus, « / » ou « ./ » en tête ancre à la
// racine, « / » final ne désigne que des dossiers (et donc tout ce qu'ils contiennent).
// « \ » vaut « / » (chemin écrit à la façon de Windows) : les chemins analysés n'ont que des « / ».
export function motif(modele) {
  const droit = modele.replace(/\\/g, '/');
  const corps = droit.replace(/^(?:\.?\/)+/, ''), texte = corps.replace(/\/+$/, '');
  if (!texte || texte === '.') throw new ErreurConfig(`.waferscape.json: pattern “${modele}” does not specify a path.`,
      `.waferscape.json : le motif « ${modele} » ne désigne aucun chemin.`);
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

// Dans pyproject.toml, une source de paquets ou un outil peut aussi avoir un « name ».
// Chaque en-tête, y compris [[tool.poetry.source]], termine la section précédente.
function nomPython(texte) {
  let section, poetry, delimiteur;
  for (const ligne of texte.split('\n')) {
    const net = ligne.trim();
    // Une description sur plusieurs lignes peut contenir un exemple de configuration.
    if (delimiteur) {
      if (net.includes(delimiteur)) delimiteur = undefined;
      continue;
    }
    const bloc = /^[\w.-]+\s*=\s*("""|''')/.exec(net);
    if (bloc) {
      if (!net.includes(bloc[1], bloc[0].length)) delimiteur = bloc[1];
      continue;
    }
    if (net.startsWith('[')) {
      section = /^\[\s*(project|tool\s*\.\s*poetry)\s*\]\s*(?:#.*)?$/.exec(net)?.[1];
      continue;
    }
    if (!section) continue;
    const nom = /^name\s*=\s*(["'])(.*?)\1\s*(?:#.*)?$/.exec(net)?.[2].trim();
    if (!nom) continue;
    if (section === 'project') return nom;
    poetry = nom;
  }
  return poetry;
}

// Nom du projet : réglage, puis manifestes JSON, puis pyproject.toml, puis nom du dossier.
function nomDuProjet(racine, reglage) {
  if (reglage) return reglage;
  for (const fichier of ['package.json', 'composer.json', 'pyproject.toml']) {
    try {
      const texte = fs.readFileSync(path.join(racine, fichier), 'utf8');
      const nom = fichier === 'pyproject.toml' ? nomPython(texte) : JSON.parse(texte).name;
      if (typeof nom === 'string' && nom.trim()) return nom.trim();
    } catch { /* manifeste absent ou illisible : essayer le suivant */ }
  }
  return path.basename(racine) || racine;
}

// Ce que dit JSON.parse (moteur V8 de Node), dans les deux langues ; une cause inconnue reste telle quelle.
const CAUSES_JSON = [
  [/^Unexpected end of JSON input/, `le texte s'arrête avant la fin`, `unexpected end of input`],
  [/^Unterminated string/, `une chaîne n'est pas fermée`, `unterminated string`],
  [/^Bad escaped character/, `« \\ » suivi de ce caractère n'est pas permis (dans un chemin, écrire « / »)`, `invalid escape after “\\” (use “/” in paths)`],
  [/^Expected double-quoted property name|^Expected property name/, `un nom de propriété (entre guillemets) ou une accolade fermante est attendu ici`, `expected a double-quoted property name or a closing brace`],
  [/^Expected ',' or '}' after property value/, `une virgule ou une accolade fermante est attendue après cette valeur`, `expected a comma or a closing brace after the value`],
  [/^Expected ':' after property name/, `deux-points sont attendus après ce nom`, `expected a colon after the property name`],
  [/^Unexpected non-whitespace character after JSON/, `du texte suit la fin de l'objet`, `unexpected text after the object`],
  [/^Unexpected (?:token|number|identifier)/, `caractère inattendu ici`, `unexpected character`],
];

// Lit et contrôle .waferscape.json. Rend { nom, exclus, maxLinks, gitignore, includeLibraries, regles, fichier }.
export function lireConfig(racine) {
  const fichier = path.join(racine, '.waferscape.json');
  let brut;
  try { brut = fs.readFileSync(fichier, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') throw new ErreurConfig(`Cannot read .waferscape.json (${e.code}).`,
      `.waferscape.json est illisible (${e.code}).`);
    return { nom: nomDuProjet(racine), exclus: [], maxLinks: LIENS_MAX, gitignore: true, includeLibraries: false, regles: [], fichier: null };
  }
  brut = brut.charCodeAt(0) === 0xfeff ? brut.slice(1) : brut;
  let doc;
  try { doc = JSON.parse(brut); } catch (e) {
    // L'erreur est située là où JSON.parse s'est arrêté ; sans position (texte coupé), à la fin du fichier.
    const avant = brut.slice(0, Number(/position (\d+)/.exec(e.message)?.[1] ?? brut.length));
    const ligne = (avant.match(/\n/g) || []).length + 1, colonne = avant.length - avant.lastIndexOf('\n');
    const [, fr, en] = CAUSES_JSON.find(([re]) => re.test(e.message)) || [];
    throw new ErreurConfig(`.waferscape.json: invalid JSON (line ${ligne}, column ${colonne}): ${en || e.message}`,
      `.waferscape.json n'est pas du JSON valide (ligne ${ligne}, colonne ${colonne}) : ${fr || e.message}`);
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new ErreurConfig(`.waferscape.json: expected an object { … }.`,
      '.waferscape.json doit contenir un objet { … }.');
  for (const cle of Object.keys(doc)) if (!['name', 'exclude', 'maxLinks', 'gitignore', 'includeLibraries', 'rules'].includes(cle)) throw new ErreurConfig(`.waferscape.json: unknown key “${cle}”. Expected name, exclude, maxLinks, gitignore, includeLibraries or rules.`,
      `.waferscape.json : clé « ${cle} » inconnue. Reconnues : name, exclude, maxLinks, gitignore, includeLibraries, rules.`);
  if (doc.name !== undefined && (typeof doc.name !== 'string' || !doc.name.trim())) throw new ErreurConfig(`.waferscape.json: “name” must be a non-empty string.`,
      '.waferscape.json : « name » doit être un nom.');
  if (doc.exclude !== undefined && !(Array.isArray(doc.exclude) && doc.exclude.every((m) => typeof m === 'string' && m))) throw new ErreurConfig(`.waferscape.json: “exclude” must be a list of path patterns.`,
      '.waferscape.json : « exclude » doit être une liste de motifs de chemin.');
  if (doc.maxLinks !== undefined && !(Number.isInteger(doc.maxLinks) && doc.maxLinks >= 0)) throw new ErreurConfig(`.waferscape.json: “maxLinks” must be a non-negative integer.`,
      '.waferscape.json : « maxLinks » doit être un nombre entier positif.');
  if (doc.gitignore !== undefined && typeof doc.gitignore !== 'boolean') throw new ErreurConfig(`.waferscape.json: “gitignore” must be true or false.`,
      '.waferscape.json : « gitignore » doit être true ou false.');
  if (doc.includeLibraries !== undefined && typeof doc.includeLibraries !== 'boolean') throw new ErreurConfig(`.waferscape.json: “includeLibraries” must be true or false.`,
      '.waferscape.json : « includeLibraries » doit être true ou false.');
  if (doc.rules !== undefined && !Array.isArray(doc.rules)) throw new ErreurConfig(`.waferscape.json: “rules” must be a list.`,
      '.waferscape.json : « rules » doit être une liste.');
  const regles = (doc.rules || []).map((r, i) => {
    const rule = `rule ${i + 1} in “rules”`;
    const ou = `règle ${i + 1} de « rules »`;
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw new ErreurConfig(`.waferscape.json: ${rule} must be an object.`,
      `.waferscape.json : ${ou} doit être un objet.`);
    for (const cle of Object.keys(r)) if (!['path', 'layer', 'module', 'kind'].includes(cle)) throw new ErreurConfig(`.waferscape.json: ${rule}, unknown key “${cle}”. Expected path, layer, module or kind.`,
      `.waferscape.json : ${ou}, clé « ${cle} » inconnue. Reconnues : path, layer, module, kind.`);
    if (typeof r.path !== 'string' || !r.path) throw new ErreurConfig(`.waferscape.json: ${rule}, “path” must be a path pattern.`,
      `.waferscape.json : ${ou}, « path » doit être un motif de chemin.`);
    if (r.layer !== undefined && !COUCHES.includes(r.layer)) throw new ErreurConfig(`.waferscape.json: ${rule}, unknown layer “${r.layer}”. Layers: ${COUCHES.join(', ')}.`,
      `.waferscape.json : ${ou}, couche « ${r.layer} » inconnue. Couches : ${COUCHES.join(', ')}.`);
    if (r.kind !== undefined && !GENRES.includes(r.kind)) throw new ErreurConfig(`.waferscape.json: ${rule}, unknown kind “${r.kind}”. Kinds: ${GENRES.join(', ')}.`,
      `.waferscape.json : ${ou}, genre « ${r.kind} » inconnu. Genres : ${GENRES.join(', ')}.`);
    if (r.module !== undefined && (typeof r.module !== 'string' || !r.module.trim())) throw new ErreurConfig(`.waferscape.json: ${rule}, “module” must be a non-empty string.`,
      `.waferscape.json : ${ou}, « module » doit être un nom.`);
    return { motif: motif(r.path), layer: r.layer, module: r.module?.trim(), kind: r.kind };
  });
  return {
    nom: nomDuProjet(racine, doc.name?.trim()),
    exclus: (doc.exclude || []).map(motif),
    maxLinks: doc.maxLinks ?? LIENS_MAX,
    gitignore: doc.gitignore ?? true,
    includeLibraries: doc.includeLibraries ?? false,
    regles,
    fichier,
  };
}
