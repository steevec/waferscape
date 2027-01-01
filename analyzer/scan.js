// Waferscape — lecture des fichiers d'un projet.
//
// Ce que la ville montre d'un fichier (lignes, genre, traits) et ce qui le relie aux autres
// (imports, includes, tables citées) est relevé ICI, par motifs, sans analyseur syntaxique ni
// dépendance. Avant toute recherche, chaînes et commentaires sont remplacés par des espaces en
// conservant les retours à la ligne : un « class="…" » d'attribut HTML n'est pas une classe, un
// « SELECT … FROM … » en commentaire n'est pas une requête. `m` est ce texte masqué ; `code` garde
// les chaînes (commentaires masqués) pour les motifs qui lisent un littéral : import … from 'x',
// include 'x.php', app.get('/x') ; `chaines` est la liste des valeurs des chaînes.
// Limites assumées : une expression régulière JS exotique, un heredoc mal fermé ou une apostrophe
// typographique (« l'été ») tombée hors d'une chaîne peuvent masquer la fin d'un bloc.
//
// Coût : un passage par fichier et par variante, en mémoire. Jamais « ^\s* » en mode multiligne sur
// du texte masqué (les espaces rendent la recherche quadratique) : « ^[ \t]* » seulement.
// Le coût doit rester LINÉAIRE, y compris sur un fichier mal formé (2 Mo sont acceptés) : pas de
// motif qui cherche sans borne un caractère fermant peut-être absent, pas de recherche dans une liste
// qui grandit avec le fichier (scripts/analyseur.test.js le contrôle).

import fs from 'node:fs';
import path from 'node:path';
import { ErreurLocalisee } from './config.js';
import { releverSql } from './sql.js';
import { django, laravel, prisma } from './orm.js';
import { cle, dossiersDe, gardesParGit } from './git.js';
import {
  Masque, finChaine, profondeurs, fermetures, parentheses, entetes, dansPlages, compter, compterLignes, pleins, sqlDesChaines,
} from './texte.js';
import { releverDesignesPython } from './chemins-python.js';
import { pageGabarit, sansCommentaires, vuesExpress, vuesHtml, vuesPhp, vuesPython } from './gabarits.js';
import { joindreRoute, lierNom, montagesExpress, prefixesJs, routesDecorateurs, routeursPython } from './routeurs.js';
import { routesPhp } from './routes-php.js';
import { attributsPhp } from './attributs-php.js';
import { LANGAGES } from './langages/index.js';

// Extension -> langue. Tout autre fichier n'est pas ouvert.
export const EXTENSIONS = {
  php: 'php', phtml: 'php',
  js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'ts', tsx: 'ts', mts: 'ts', cts: 'ts', vue: 'vue', svelte: 'svelte',
  py: 'py', sql: 'sql', prisma: 'prisma', html: 'html', htm: 'html', twig: 'html', ejs: 'html',
  css: 'css', scss: 'css', less: 'css', sass: 'css', styl: 'css', pcss: 'css',
  ...Object.fromEntries([...LANGAGES.values()].flatMap((l) => l.extensions.map((x) => [x, l.langue]))),
};

function identifierLangue(chemin) {
  const extension = path.extname(chemin).slice(1).toLowerCase();
  const langue = Object.hasOwn(EXTENSIONS, extension) ? EXTENSIONS[extension] : undefined;
  return { extension, langue };
}

// Langages connus mais non lus : leurs fichiers sont comptés, jamais ouverts, pour que le bilan dise ce qui
// manque à la ville. Un .h sert au C comme au C++ : les deux sont comptés ensemble.
const NON_LUS = new Map(Object.entries({
  'Visual Basic': 'vb', 'F#': 'fs fsx', 'C/C++': 'c h cc cpp cxx hh hpp hxx ino', 'Objective-C': 'm mm',
  Java: 'java', Kotlin: 'kt kts', Scala: 'scala', Groovy: 'groovy', Clojure: 'clj cljs cljc',
  Go: 'go', Rust: 'rs', Zig: 'zig', Nim: 'nim', Swift: 'swift', Ruby: 'rb', Perl: 'pl pm', Lua: 'lua', R: 'r', Julia: 'jl',
  Elixir: 'ex exs', Erlang: 'erl', Haskell: 'hs', OCaml: 'ml mli', Pascal: 'pas', Fortran: 'f90 f95', Solidity: 'sol', GDScript: 'gd',
  CoffeeScript: 'coffee', Astro: 'astro',
}).flatMap(([nom, extensions]) => extensions.split(' ').map((x) => [x, nom])));

// Dépendances tierces, sorties d'outils, réglages d'éditeur : jamais parcourus.
const TIERS = new Set(['.git', '.hg', '.svn', 'node_modules', 'vendor', 'bower_components', 'third_party', 'third-party', 'thirdparty', '__pypackages__', '.venv', 'venv', 'dist', 'build', 'out', 'coverage', '.next', '.nuxt', '.svelte', '.angular', '.output', '.vercel', '.netlify', '.cache', '.parcel-cache', '.turbo', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '__pycache__', '.idea', '.vscode', '.waferscape-cache']);
export const OCTETS_MAX = 2 * 1024 * 1024;
const FICHIERS_MAX = 50000;
// Lus par l'analyse sans être dessinés : noms de paquets, alias d'importation, projets .NET.
const REGLAGES = /^(?:package\.json|composer\.json|[jt]sconfig.*\.json|pubspec\.yaml|pyproject\.toml|.+\.csproj)$/i;

// Copies hors de vendor/ : le nom du dossier seul ne suffit jamais. On ne suit ni
// lien ni jonction, même pour chercher la signature dans le sous-dossier src/.
const SIGNATURES = new Map([
  ['CKEditor', ['ckeditor.js']],
  ['PHPExcel', ['autoloader.php', '../phpexcel.php']],
  ['PHPMailer', ['class.phpmailer.php', 'phpmailer.php', 'src/phpmailer.php']],
  ['getID3', ['getid3.php']],
  ['TinyMCE', ['tinymce.js', 'tinymce.min.js']],
  ['TCPDF', ['tcpdf.php']],
  ['FPDF', ['fpdf.php']],
  ['mPDF', ['mpdf.php', 'src/mpdf.php']],
].map(([nom, fichiers]) => [nom.toLowerCase(), { nom, fichiers }]));

function reconnue(signature, dossier, entrees, parent, visible) {
  const contient = (liste, nom, prefixe = '') => liste.some((e) =>
    e.isFile() && e.name.toLowerCase() === nom && visible(prefixe + e.name));
  return signature.fichiers.some((chemin) => {
    if (!chemin.includes('/')) return contient(entrees, chemin);
    const [sousDossier, fichier] = chemin.split('/');
    if (sousDossier === '..') return contient(parent, fichier, '../');
    const src = entrees.find((e) => e.isDirectory() && e.name.toLowerCase() === sousDossier);
    if (!src || !visible(src.name + '/')) return false;
    try { return contient(fs.readdirSync(path.join(dossier, src.name), { withFileTypes: true }), fichier, src.name + '/'); }
    catch { return false; }
  });
}

export class ErreurDossier extends ErreurLocalisee {}

// Ouvrir la racine avant sa configuration, sinon un refus peut être attribué à .waferscape.json.
export function lireRacine(dossier) {
  try { return fs.readdirSync(dossier, { withFileTypes: true }); }
  catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') throw new ErreurDossier(`“${dossier}” is not a folder.`, `« ${dossier} » n'est pas un dossier.`);
    throw new ErreurDossier(`Cannot read folder “${dossier}” (${e.code}).`, `Impossible de lire le dossier « ${dossier} » (${e.code}).`);
  }
}

// Parcourt `racine` et rend les fichiers de code, en chemin relatif à barres obliques, triés par
// ordre d'octets (deux analyses du même projet donnent le même modèle). Liens symboliques et
// jonctions ne sont pas suivis. Une racine illisible arrête l'analyse, un sous-dossier illisible est compté et sauté.
// Dans un dépôt git, ce que ses .gitignore écartent est compté mais pas rendu (option gitignore à faux :
// tout est rendu). Un dossier
// où git ne garde aucun fichier n'est pas ouvert, il compte pour un dans `comptes.dossiersGit`.
// `depots` : les dépôts git rencontrés, en dossiers relatifs finis par une barre ('' pour la racine).
// `reglages` : les fichiers de réglage gardés, avec taille et date ; ils servent à l'empreinte du projet (analyze.js).
// `comptes.nonLus` : { langage: fichiers } du code que la ville aurait montré si son langage était lu.
export function lister(racine, exclus = () => false, { gitignore = true, includeLibraries = false } = {}, entreesRacine = lireRacine(racine)) {
  const fichiers = [], reglages = [], depots = [], comptes = { tiers: 0, bibliotheques: [], exclus: 0, compres: 0, gros: 0, limite: 0, gitignore: 0, dossiersGit: 0, dossiersIllisibles: 0, nonLus: {} };
  // `garde` : null sans git, sinon { liste, dossiers, depuis } — les chemins du dépôt courant et les dossiers
  // qui les contiennent, relatifs à `depuis`.
  const depot = (absolu, rel) => { const liste = gardesParGit(absolu); if (liste) depots.push(rel); return liste && { liste, dossiers: dossiersDe(liste), depuis: rel.length }; };
  const estGarde = (garde, relatif) => !garde || garde.liste.has(cle(relatif.slice(garde.depuis)));
  const parcourir = (absolu, rel, garde, signature, parent) => {
    let entrees = entreesRacine;
    if (rel) {
      try { entrees = fs.readdirSync(absolu, { withFileTypes: true }); }
      catch { comptes.dossiersIllisibles++; return; }
    }
    if (signature && reconnue(signature, absolu, entrees, parent, (chemin) => {
      const relatif = path.posix.join(rel, chemin);
      if (!garde) return true;
      if (chemin.startsWith('../') && garde.depuis === rel.length) return false;
      return relatif.endsWith('/') ? garde.dossiers.has(cle(relatif.slice(garde.depuis, -1))) : estGarde(garde, relatif);
    })) {
      comptes.bibliotheques.push(signature.nom);
      return;
    }
    entrees.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const ent of entrees) {
      const nom = ent.name, relatif = rel + nom;
      if (ent.isDirectory()) {
        if (TIERS.has(nom.toLowerCase())) { comptes.tiers++; continue; }
        if (exclus(relatif + '/')) { comptes.exclus++; continue; }   // barre finale : c'est un dossier
        const nomGit = garde && cle(relatif.slice(garde.depuis)), imbrique = !!garde && garde.liste.has(nomGit);
        if (garde && !imbrique && !garde.dossiers.has(nomGit)) { comptes.dossiersGit++; continue; }
        if (fichiers.length >= FICHIERS_MAX) { comptes.limite++; continue; }   // le plafond atteint, on ne descend plus
        const chemin = path.join(absolu, nom);
        // Sous-module ou dépôt imbriqué que le dépôt courant n'ignore pas : ses propres règles valent.
        const signature = !includeLibraries && SIGNATURES.get(nom.toLowerCase());
        parcourir(chemin, relatif + '/', imbrique ? depot(chemin, relatif + '/') : garde, signature, entrees);
      } else if (ent.isFile()) {
        if (REGLAGES.test(nom) && !exclus(relatif) && estGarde(garde, relatif)) {
          try { const { size, mtimeMs } = fs.statSync(path.join(absolu, nom)); reglages.push({ chemin: relatif, taille: size, mtimeMs }); } catch { /* disparu entre-temps */ }
          continue;
        }
        const { extension, langue } = identifierLangue(nom);
        const nonLu = !langue && NON_LUS.get(extension);
        if (nonLu) {
          if (!exclus(relatif) && estGarde(garde, relatif)) comptes.nonLus[nonLu] = (comptes.nonLus[nonLu] || 0) + 1;
          continue;
        }
        if (langue === 'prisma' && nom !== 'schema.prisma') continue;
        if (!langue || exclus(relatif)) { if (langue) comptes.exclus++; continue; }
        if (!estGarde(garde, relatif)) { comptes.gitignore++; continue; }
        if (LANGAGES.get(langue)?.genere?.(relatif)) { comptes.generes = (comptes.generes || 0) + 1; continue; }
        if (/\.(?:min|packed|bundle|chunk)\.\w+$/i.test(nom)) { comptes.compres++; continue; }
        let etat;
        try { etat = fs.statSync(path.join(absolu, nom)); } catch { continue; }
        if (etat.size > OCTETS_MAX) { comptes.gros++; continue; }
        if (fichiers.length >= FICHIERS_MAX) { comptes.limite++; continue; }
        fichiers.push({ chemin: relatif, langue, taille: etat.size, mtimeMs: etat.mtimeMs });
      }
    }
  };
  parcourir(racine, '', gitignore ? depot(racine, '') : null);
  return { fichiers, reglages, comptes, depots };
}

// ---- Outils propres à JavaScript --------------------------------------------------

// Un « / » commence-t-il une expression régulière JS ? Après un opérateur ou un mot-clé, oui ;
// après un identifiant, « ) » ou « ] », c'est une division.
function avantRegex(dernier, t, i) {
  if (!dernier || '(,=:[!&|?{};+-*%<>~^'.includes(dernier)) return true;
  if (/[\w$)]/.test(dernier)) {
    const mm = /([A-Za-z_$]+)[ \t]*$/.exec(t.slice(Math.max(0, i - 12), i));
    return !!mm && /^(?:return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/.test(mm[1]);
  }
  return true;
}

// Accolade du corps qui suit une liste de paramètres fermée en `i - 1` (type de retour TypeScript
// compris), -1 si le corps n'est pas un bloc.
function debutCorps(m, i, fermeture) {
  while (i < m.length && /\s/.test(m[i])) i++;
  if (m[i] !== ':') return m[i] === '{' ? i : -1;
  // Un type de retour tient à moins de 1 000 caractères.
  let prof = 0, j = i;
  const fin = Math.min(m.length, i + 1000);
  for (; j < fin; j++) {
    const c = m[j];
    if (c === '(' || c === '[') prof++;
    else if (c === ')' || c === ']') prof--;
    else if (c === '{' && prof === 0) {
      const suite = fermeture(j) + 1, k = suite + m.slice(suite, suite + 20).search(/\S/);
      // « Promise<{ … }> { », « { … }[] { », « { … } | null { » : l'accolade est dans le type, le corps vient après.
      if (suite > j && /[>[|&]/.test(m[k] || '')) j = suite - 1; else return m[k] === '{' ? k : j;
    } else if (c === ';' || c === '\n') return -1;
  }
  return -1;
}

// ---- Masquage ---------------------------------------------------------------------

// PHP. Le HTML hors balises est masqué ; quand `html` est un tableau, chaque morceau y est déposé
// avant d'être masqué et `hors` compte ses caractères (sert à reconnaître une vue).
function masquerPhp(t, chaines, html) {
  const M = new Masque(t), valeurs = chaines ? [] : null;
  let hors = 0, i = 0;
  while (i < t.length) {
    const o = t.indexOf('<?', i), fin = o < 0 ? t.length : o;
    if (fin > i && html) { html.push(t.slice(i, fin)); hors += pleins(t.slice(i, fin)); }
    M.blanc(i, fin);
    if (o < 0) break;
    const tete = t.slice(o + 2, o + 6);
    const lg = /^php(?![\w])/i.test(tete) ? 5 : tete[0] === '=' ? 3 : tete[0] === undefined || /\s/.test(tete[0]) ? 2 : 0;
    if (!lg) { if (html) { html.push('<?'); hors += 2; } M.blanc(o, o + 2); i = o + 2; continue; }
    M.blanc(o, o + lg); i = o + lg;
    while (i < t.length) {
      const c = t[i];
      if (c === '?' && t[i + 1] === '>') { M.blanc(i, i + 2); i += 2; break; }
      if ((c === '/' && t[i + 1] === '/') || (c === '#' && t[i + 1] !== '[')) {
        // « #[ » ouvre un attribut (PHP 8), pas un commentaire.
        let k = i;
        while (k < t.length && t[k] !== '\n' && !(t[k] === '?' && t[k + 1] === '>')) k++;
        M.blanc(i, k); i = k; continue;
      }
      if (c === '/' && t[i + 1] === '*') { const f = t.indexOf('*/', i + 2); const fin = f < 0 ? t.length : f + 2; M.blanc(i, fin); i = fin; continue; }
      if (c === '\'' || c === '"' || c === '`') {
        const f = finChaine(t, i, c, false);
        if (chaines) { M.blanc(i, f); valeurs.push(t.slice(i + 1, f > i + 1 && t[f - 1] === c ? f - 1 : f)); }
        i = f; continue;
      }
      if (c === '<' && t.startsWith('<<<', i)) {
        const mm = /^<<<[ \t]*(['"]?)([A-Za-z_]\w*)\1\r?\n/.exec(t.slice(i, i + 120));
        if (!mm) { i++; continue; }
        const ferme = new RegExp('\\n[ \\t]*' + mm[2] + '(?![\\w])', 'g');
        ferme.lastIndex = i + mm[0].length;
        const r = ferme.exec(t), fin = r ? r.index + r[0].length : t.length;
        if (chaines) { M.blanc(i, fin); valeurs.push(t.slice(i + mm[0].length, r ? r.index : t.length)); }
        i = fin; continue;
      }
      i++;
    }
  }
  return { m: M.texte(), chaines: valeurs, hors };
}

// JS, TS et dérivés : chaînes d'une ligne non fermée, littéraux gabarit avec « ${ … } », expressions
// régulières devinées d'après le signe qui les précède. `positions` : [début, fin] des chaînes entre guillemets.
function masquerJs(t, chaines) {
  const M = new Masque(t), valeurs = chaines ? [] : null, positions = [], gabarits = [], attente = [];
  let prof = 0, dernier = '', i = 0, morceau = '';
  // `i` est après « ` » ou après le « } » d'un « ${ … } » : masque jusqu'à la fin du gabarit ou de l'interpolation.
  const gabarit = () => {
    const de = i;
    for (;;) {
      if (i >= t.length) { M.blanc(de, i); break; }
      const c = t[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '`') {
        M.blanc(de, i + 1);
        if (chaines) { valeurs.push(morceau + t.slice(de, i)); morceau = attente.pop(); }
        i++; dernier = '`'; break;
      }
      if (c === '$' && t[i + 1] === '{') { M.blanc(de, i + 2); if (chaines) morceau += t.slice(de, i) + '\u0000'; gabarits.push(prof); prof++; dernier = '{'; i += 2; break; }
      i++;
    }
  };
  while (i < t.length) {
    const c = t[i];
    if (c === '/' && t[i + 1] === '/') { const f = t.indexOf('\n', i); const fin = f < 0 ? t.length : f; M.blanc(i, fin); i = fin; continue; }
    if (c === '/' && t[i + 1] === '*') { const f = t.indexOf('*/', i + 2); const fin = f < 0 ? t.length : f + 2; M.blanc(i, fin); i = fin; continue; }
    if (c === '\'' || c === '"') {
      const f = finChaine(t, i, c, true);
      if (chaines) { M.blanc(i, f); positions.push([i, f]); valeurs.push(t.slice(i + 1, t[f - 1] === c ? f - 1 : f)); }
      i = f; dernier = c; continue;
    }
    if (c === '`') { if (chaines) { attente.push(morceau); morceau = ''; } i++; gabarit(); continue; }
    // « </ » ferme une balise JSX, ce n'est pas une expression régulière.
    if (c === '/' && t[i - 1] !== '<' && avantRegex(dernier, t, i)) {
      const de = i;
      let classe = false;
      for (i++; i < t.length && t[i] !== '\n'; i++) {
        const d = t[i];
        if (d === '\\') { i++; continue; }
        if (d === '[') classe = true;
        else if (d === ']') classe = false;
        else if (d === '/' && !classe) break;
      }
      if (t[i] === '/') { i++; while (/[a-z]/i.test(t[i] || '')) i++; }
      M.blanc(de, i); dernier = '/'; continue;
    }
    if (c === '{') { prof++; dernier = c; i++; continue; }
    if (c === '}') {
      if (gabarits.length && gabarits[gabarits.length - 1] === prof - 1) { gabarits.pop(); prof--; M.blanc(i, i + 1); i++; gabarit(); continue; }
      if (prof > 0) prof--;
      dernier = c; i++; continue;
    }
    if (c > ' ') dernier = c;
    i++;
  }
  return { m: M.texte(), chaines: valeurs, positions };
}

// Python : « # » en commentaire, chaînes simples ou triples.
function masquerPython(t, chaines) {
  const M = new Masque(t), valeurs = chaines ? [] : null, positions = [];
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    if (c === '#') { const f = t.indexOf('\n', i); const fin = f < 0 ? t.length : f; M.blanc(i, fin); i = fin; continue; }
    if (c === '\'' || c === '"') {
      const triple = t[i + 1] === c && t[i + 2] === c;
      let f;
      if (triple) { const k = t.indexOf(c + c + c, i + 3); f = k < 0 ? t.length : k + 3; }
      else f = finChaine(t, i, c, true);
      if (chaines) {
        M.blanc(i, f);
        const fermee = triple ? f > i + 3 : t[f - 1] === c;
        valeurs.push(t.slice(i + (triple ? 3 : 1), triple ? (fermee ? f - 3 : f) : fermee ? f - 1 : f));
        positions.push(i);
      }
      i = f; continue;
    }
    i++;
  }
  return { m: M.texte(), chaines: valeurs, positions };
}

function masquerSql(t) {
  const M = new Masque(t);
  let i = 0, q = '';
  while (i < t.length) {
    const c = t[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; i++; continue; }
    if (c === '\'' || c === '"' || c === '`') { q = c; i++; continue; }
    if ((c === '-' && t[i + 1] === '-') || (c === '#' && !/[>\-#]/.test(t[i + 1] || ''))) { const f = t.indexOf('\n', i); const fin = f < 0 ? t.length : f; M.blanc(i, fin); i = fin; continue; }
    if (c === '/' && t[i + 1] === '*') { const f = t.indexOf('*/', i + 2); const fin = f < 0 ? t.length : f + 2; M.blanc(i, fin); i = fin; continue; }
    i++;
  }
  return M.texte();
}

function masquerCss(t) {
  const M = new Masque(t);
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    // Une chaîne CSS ne passe pas la ligne : une apostrophe isolée ne masque pas la suite.
    if (c === '\'' || c === '"') { const f = finChaine(t, i, c, true); M.blanc(i, f); i = f; continue; }
    if (c === '/' && t[i + 1] === '*') { const f = t.indexOf('*/', i + 2); const fin = f < 0 ? t.length : f + 2; M.blanc(i, fin); i = fin; continue; }
    // « // » (SCSS, Sass, Less) : seulement en début de ligne ou après un blanc, jamais dans « url(//hôte) ».
    if (c === '/' && t[i + 1] === '/' && (i === 0 || /\s/.test(t[i - 1]))) { const f = t.indexOf('\n', i); const fin = f < 0 ? t.length : f; M.blanc(i, fin); i = fin; continue; }
    i++;
  }
  return M.texte();
}

// Les feuilles qu'une feuille de style charge : « @import » (CSS, SCSS, Sass, Less), « @use » et
// « @forward » (SCSS, Sass). `m` est le texte masqué, de mêmes positions que `texte` : il dit où sont
// les directives hors commentaires et chaînes, l'adresse se lit dans l'original.
function importsDeStyle(texte, m) {
  const directive = /@(import|use|forward)(?![\w-])/g, specs = [];
  // Une adresse : entre guillemets, dans url(…), ou nue (syntaxe indentée de Sass).
  const adresse = /[ \t]*(?:url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^\s"')]+))\s*\)|"([^"\n]*)"|'([^'\n]*)'|([\w.\/~][\w.\/~-]*))/y;
  const options = /[ \t]*\([a-z, \t]*\)/y, virgule = /[ \t]*,\s*/y;
  for (let r; (r = directive.exec(m));) {
    let i = directive.lastIndex;
    options.lastIndex = i;
    if (options.test(texte)) i = options.lastIndex; // Less : « @import (reference) "x" ».
    for (;;) {
      adresse.lastIndex = i;
      const a = adresse.exec(texte);
      if (!a) break;
      const spec = a.slice(1).find((x) => x !== undefined);
      if (spec) specs.push(spec);
      virgule.lastIndex = adresse.lastIndex;
      if (r[1] !== 'import' || !virgule.test(texte)) break;
      i = virgule.lastIndex;
    }
  }
  return [...new Set(specs)];
}

// ---- Motifs ----------------------------------------------------------------------

const CLES_PHP = new Set(('self static parent array callable string int float bool void mixed null false true object iterable never class interface trait enum new instanceof catch extends implements function abstract final public private protected readonly var const static global echo print return if else elseif while for foreach do switch case default break continue goto try finally throw use namespace match fn clone declare unset isset empty list and or xor yield from as require include true false null').split(' '));
// Types fournis par PHP ou ses extensions : employés partout, jamais déclarés par le projet.
const NOYAU_PHP = new Set(('exception error throwable typeerror valueerror errorexception assertionerror compilationerror parseerror argumentcounterror arithmeticerror divisionbyzeroerror unhandledmatcherror invalidargumentexception domainexception lengthexception logicexception outofrangeexception overflowexception rangeexception runtimeexception underflowexception unexpectedvalueexception badfunctioncallexception badmethodcallexception jsonexception pdo pdostatement pdoexception mysqli mysqli_result mysqli_stmt stdclass closure generator fiber enum arrayobject arrayiterator iterator iteratoraggregate traversable countable jsonserializable serializable stringable arrayaccess datetime datetimeimmutable datetimeinterface datetimezone dateinterval dateperiod domdocument domelement domnode domnodelist domxpath domattr simplexmlelement xmlreader xmlwriter reflectionclass reflectionmethod reflectionfunction reflectionobject reflectionproperty reflectionparameter reflectionnamedtype reflectionuniontype reflectionexception splstack splqueue splobjectstorage splpriorityqueue splfixedarray spldoublylinkedlist splfileinfo splfileobject spltempfileobject splsubject splobserver recursivedirectoryiterator recursiveiteratoriterator directoryiterator filesystemiterator globiterator iteratoriterator limititerator appenditerator callbackfilteriterator filteriterator curlfile curlhandle curlmultihandle finfo sessionhandler sessionhandlerinterface sessionidinterface sessionupdatetimestamphandlerinterface ziparchive phar redis memcached memcache imagick gdimage soapclient soapserver soapfault weakmap weakreference intldateformatter numberformatter collator locale normalizer messageformatter transliterator intltimezone intlcalendar resourcebundle sensitiveparameter sensitiveparametervalue attribute allowdynamicproperties returntypewillchange deprecated override unitenum backedenum').split(' '));

// Appliqués au fichier entier (« gm ») et au début de chaque corps de classe (« y »).
const METHODE_JS = /^[ \t]*(?:(?:public|private|protected|static|async|get|set|override|readonly|abstract|declare)\s+){0,6}(?:\*\s*)?(#?[A-Za-z_$][\w$]*)\s*(?:<[^>{]{0,500}?>\s*)?\(/gm;
const PROP_FLECHEE = /^[ \t]*(?:(?:public|private|protected|static|readonly|override|declare)\s+){0,6}(#?[A-Za-z_$][\w$]*)\s*(?::[^=\n]{1,120}?)?=\s*(?:async\s*)?(?:\((?:[^()\n]|\([^()]*\))*\)|[A-Za-z_$][\w$]*)\s*(?::[^=\n]{1,120}?)?=>/gm;
const MOTS_METHODE = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'with', 'await', 'typeof', 'new', 'else', 'do', 'try', 'throw', 'case', 'yield', 'delete', 'void', 'in', 'of']);
const FLECHEE = /(?<![\w$.])(?:export\s+(?:default\s+)?)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]{1,160}?)?=\s*(?:async\s+)?(?:\((?:[^()]|\([^()]*\))*\)|[A-Za-z_$][\w$]*)\s*(?::[^=;]{1,160}?)?=>/g;

const BRANCHEMENTS = /\b(?:if|elseif|for|foreach|while|case|catch)\b|&&|\|\||\?\?|\?(?=[\s$'"\d(])/g;
const BRANCHEMENTS_PY = /\b(?:if|elif|for|while|except|and|or|assert|case)\b/g;
const DOM = /\bdocument\s*\.|\bwindow\s*\.|\blocalStorage\b|\bsessionStorage\b|\bnavigator\s*\.|\bcustomElements\b|\bHTMLElement\b|\bquerySelector(?:All)?\s*\(|\bgetElementBy\w+\s*\(|\.innerHTML\b|\.classList\b|\blocation\s*\./g;
const FETCH = /\bfetch\s*\(|\bXMLHttpRequest\b|\baxios\b|\$\.(?:ajax|get|getJSON|post)\s*\(|\bWebSocket\b|\bEventSource\b/g;
const EVENEMENTS_JS = /\bon[A-Z]\w*\s*=\s*[{"']|\bon(?:click|change|input|submit|keydown|keyup|load|error|mouse\w+|focus|blur)\s*=\s*["']/g;
const EXTERNES_JS = /\bhttps?:\/\/[^\s'"`<>)\\]+/g;
const TESTS_JS = /(?<![\w$.])(?:it|test)(?:\.(?:skip|only|todo|concurrent|fails|sequential))*(\.each)?\s*\(/g;
const COMPOSANT_JS = /\bdefineComponent\s*\(|\bVue\.(?:component|extend)\s*\(|\bcustomElements\.define\s*\(|\bReact\.createElement\s*\(|(?<![\w$.])createElement\s*\(/g;
// Un client HTTP (axios, une encapsulation nommée api…) appelle les mêmes méthodes pour appeler une adresse : ce n'est pas une route déclarée.
const ROUTES_JS = /(?:(?<![\w$])([\w$]+)\s*|@[\w$.]*)\.(?:get|post|put|patch|delete|all|any|head|options|(route))\s*\(\s*(['"`])(\/[^'"`\n]*)\3|\bpath\s*:\s*(['"`])(\/[^'"`\n]*)\5/g;
const CLIENT_JS = /^(?:axios|api|http|https|fetch|request|req|superagent|ky|got|ajax|client|resource)$/;
const VERBE_EXPRESS = /\s*\)\s*\.\s*(?:get|post|put|patch|delete|all|head|options)\s*\(/y;
// Après l'adresse : un « + » la laisse incomplète ; sans second argument, il n'y a pas de gestionnaire, donc pas de route
// (« map.get('/x') », « set.delete('/x') », ou le réglage lu par « app.get('/x') » d'Express).
const ADRESSE_CALCULEE = /\s*\+/y;
const SANS_GESTIONNAIRE = /\s*(?:,\s*)?\)/y;
// Verbe en premier (« routeur.ajouter('GET', '/x', … ) ») : routeurs maison et plusieurs bibliothèques. Le nom de la méthode est
// libre ; ce qui la distingue d'un appel sortant (« xhr.open('GET', '/x') ») est ce qui suit l'adresse, et les noms des clients.
const ROUTES_VERBE = /\.([\w$]{1,60})\s*\(\s*(?:(['"`])(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|\*)\2|null)\s*,\s*(['"`])(\/[^'"`\n]*)\4\s*,(?!\s*(?:(?:true|false|null|undefined)\b|[)\d]))/g;
const METHODE_CLIENTE = /open|request|fetch|send|ajax|call|query|intercept|expect|when|invoke|inject|mock|stub/i;
const OBJET_CLIENT = /(?:^|[^\w$])(?:axios|api|https?|fetch|request|req|superagent|ky|got|ajax|resource|xhr|cy|nock|history|[\w$]*client)\s*$/i;
// Un appel dont on attend ou garde la réponse (« const r = await boucle('GET', '/x', null) ») part vers un serveur.
const REPONSE_ATTENDUE = /(?:\bawait\b|=(?!>))[^;{}\n]*$/;
const CLE_ROUTE = /(?<![\w$.])(?:(method)|url)\s*:\s*(?:(['"`])(\/[^'"`\n]*)\2)?/g;
// « path: '/x' » à côté d'un hôte ou d'un port, ou dans http.request(…) : l'adresse d'un appel sortant de Node, pas une route.
const SORTANT_AVANT = /\bhttps?\.(?:get|request)\s*\([^()]*$|(?<![\w$.])(?:host|hostname|port|socketPath)\s*[:,][^{}]*$/;
const SORTANT_APRES = /^[^{}]*?[\s,](?:host|hostname|port|socketPath)\s*[:,}]/;
// Serveur sans routeur : « pathname === '/x' », ou une variable tirée de l'adresse de la requête (« p = new URL(req.url).pathname »).
const CREE_SERVEUR = /\bcreateServer\s*\(/;
const ADRESSE_RECUE = /(?<![\w$.])([A-Za-z_$][\w$]{0,60})\s*=(?![=>])[^;\n]{0,200}?(?:\.pathname\b|\b(?:req|request)\.url\b)/g;
const COMPARAISON = /(?<![\w$.])(?:([A-Za-z_$][\w$]{0,60})|[\w$]{1,60}\.pathname|(?:req|request)\.url)\s*={2,3}\s*(['"`])(\/[^'"`\n]*)\2/g;
const APPEL_HTTP = /(?<![\w$])(?:(?<!(?<!\bwindow|\bself|\bglobalThis)\.)fetch|\$\.(?:ajax|get|getJSON|post)|axios(?:\.(?:request|get|post|put|patch|delete|head|options|postForm|putForm|patchForm))?)\s*\(\s*|\.open\s*\(\s*/g;
const VERBE_XHR = /(['"`])(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\1\s*,\s*/iy;
const ADRESSE_HTTP = /(['"`])((?!\/\/)[\w\-./:@]+)(?=\1\s*[,)}]|[?#]|(?<=\/)\$)/y;
const FICHIER_PHP = /\.(?:phtml|php)$/i;

function releverDemandes(texte, m, prof, fermeture) {
  const demandes = new Set();
  const relever = (i) => {
    // Dans le texte brut : le masque vide les gabarits (« fetch(`/notes?x=${y}`) »).
    ADRESSE_HTTP.lastIndex = i;
    const u = ADRESSE_HTTP.exec(texte)?.[2];
    if (!u || /^[\w+.-]+:/.test(u) || u === './' || (u === '/' && texte[i + 2] === '$') || STATIQUE.has(u.split('.').pop().toLowerCase())) return;
    // Conserver le dossier relatif pour les fichiers. Les routes restent exprimées depuis la racine.
    demandes.add(FICHIER_PHP.test(u) || u.startsWith('/') ? u : '/' + u.replace(/^\.\//, ''));
  };
  for (const r of texte.matchAll(APPEL_HTTP)) {
    if (m[r.index] !== texte[r.index]) continue;
    const o = r.index + r[0].length;
    if (r[0].startsWith('.open')) {
      VERBE_XHR.lastIndex = o;
      if (VERBE_XHR.test(texte)) relever(VERBE_XHR.lastIndex);
      continue;
    }
    if (m[o] !== '{') { relever(o); continue; }
    if (!/^(?:\$\.ajax|axios(?:\.request)?)\s*\(/.test(r[0])) continue;
    // Même borne que pour Fastify. Une clé url dans les données envoyées ne désigne pas le serveur.
    const f = fermeture(o);
    if (f < 0) continue;
    for (const c of texte.slice(o, Math.min(f, o + 4000)).matchAll(/[{,]\s*(?:url|'url'|"url")\s*:\s*/g)) {
      const i = o + c.index;
      if (m[i] === c[0][0] && prof[i + 1] === prof[o + 1]) relever(i + c[0].length);
    }
  }
  return demandes;
}

function releverRoutesVerbe(code, m, prof, fermeture, chemins) {
  // Un appel cité dans une chaîne est visible dans `code`, masqué dans `m`.
  const trouvees = [], avecVerbe = new Set();
  for (const r of code.matchAll(ROUTES_VERBE)) {
    if (m[r.index] !== '.' || METHODE_CLIENTE.test(r[1]) || OBJET_CLIENT.test(m.slice(Math.max(0, r.index - 60), r.index)) || REPONSE_ATTENDUE.test(m.slice(Math.max(0, r.index - 120), r.index))) continue;
    const verbe = r[3] && r[3] !== '*';
    if (verbe) avecVerbe.add(r[1]);
    trouvees.push([r[1], verbe, r[5]]);
  }
  // null et « * » (tous les verbes) ne disent rien seuls (« f.call(null, '/x', y) ») : la même méthode doit aussi recevoir un verbe.
  for (const [methode, verbe, chemin] of trouvees) if (verbe || avecVerbe.has(methode)) chemins.add(chemin);
  if (CREE_SERVEUR.test(m)) {
    // Noms retenus pour tout le fichier, sans portée : un homonyme comparé à « / » dans une autre fonction passe pour une route.
    // Se limiter au bloc de la déclaration perdrait « traiter(p) », où l'adresse est comparée dans une fonction qui la reçoit.
    const noms = new Set(['pathname']);
    for (const r of m.matchAll(ADRESSE_RECUE)) noms.add(r[1]);
    for (const r of code.matchAll(COMPARAISON)) if (m[r.index] === code[r.index] && (!r[1] || noms.has(r[1]))) chemins.add(r[3]);
  }
  // Fastify : « .route({ method: 'GET', url: '/x' }) ». Hors de « route », les mêmes clés décrivent un appel sortant ($.ajax, axios).
  for (const r of m.matchAll(/\.route\s*\(\s*\{/g)) {
    if (OBJET_CLIENT.test(m.slice(Math.max(0, r.index - 60), r.index))) continue;
    const o = r.index + r[0].length - 1, f = fermeture(o);
    if (f < 0) continue;
    let methode = false, url = null;
    // Borné : une route dont l'adresse vient après 4 000 caractères de code n'est pas relevée.
    for (const c of code.slice(o + 1, Math.min(f, o + 4000)).matchAll(CLE_ROUTE)) {
      const i = o + 1 + c.index;
      if (m[i] !== code[i] || prof[i] !== prof[o + 1]) continue;
      if (c[1]) methode = true; else url ??= c[3];
    }
    if (methode && url) chemins.add(url);
  }
}

const STATIQUE = new Set(['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'ico', 'css', 'js', 'map', 'woff', 'woff2', 'ttf', 'eot', 'json', 'txt', 'xml', 'pdf', 'mp3', 'mp4', 'webm', 'ogg', 'wav', 'zip', 'gz', 'csv', 'wasm']);

function compterTestsJs(code, m, parentheseFermante) {
  const appelAvecTitre = /\s*\(\s*['"`]/y;
  let total = 0;
  for (const r of code.matchAll(TESTS_JS)) {
    // Le masque écarte les exemples dans les chaînes. Le titre reste lisible dans « code ».
    if (m[r.index] !== code[r.index]) continue;
    const ouverture = r.index + r[0].length - 1;
    // Avec « each », sauter toute la table en temps constant, même au-delà de 4 000 caractères.
    let appel = ouverture;
    if (r[1]) {
      const fin = parentheseFermante(ouverture, Infinity);
      if (fin < 0) continue;
      appel = fin + 1;
    }
    appelAvecTitre.lastIndex = appel;
    if (appelAvecTitre.test(code)) total++;
  }
  return total;
}

// Adresses en chemin absolu (« /api/users ») trouvées dans les chaînes : elles relient un fichier
// frontal à la route qui le sert. Un gabarit est coupé à sa première interpolation.
function urlsDesChaines(chaines) {
  const urls = new Set();
  for (const v of chaines) {
    let c = v.replace(/\u0000[\s\S]*$/, ''), n = c.length;
    while (n && '.,;:!?)'.includes(c[n - 1])) n--;
    c = c.slice(0, n);
    if (c.length > 1 && c.length < 200 && /^\/[\w\-./:@]*[\w@/]$/.test(c) && c.includes('/', 1) && !/^\/+$/.test(c) && !STATIQUE.has(c.split('.').pop().toLowerCase())) urls.add(c);
  }
  return urls;
}

// Lire chaque nom entier puis sa valeur avant de chercher le suivant. Un « > » ou un
// « src= » entre guillemets reste dans la valeur. Le premier attribut de chaque nom gagne.
function attributsHtml(h, i) {
  const attrs = Object.create(null);
  const nom = /[^\t\n\f\r />=]+/y, libre = /[^\t\n\f\r >]+/y;
  while (i < h.length) {
    if (h[i] === '>') return { attrs, fin: i + 1 };
    nom.lastIndex = i;
    const r = nom.exec(h);
    if (!r) { i++; continue; }
    const cle = r[0].toLowerCase();
    i = nom.lastIndex;
    while (/[\t\n\f\r ]/.test(h[i])) i++;
    let valeur = '';
    if (h[i] === '=') {
      i++;
      while (/[\t\n\f\r ]/.test(h[i])) i++;
      if (h[i] === '"' || h[i] === "'") {
        const fin = h.indexOf(h[i], i + 1);
        if (fin < 0) return null;
        valeur = h.slice(i + 1, fin);
        i = fin + 1;
      } else {
        libre.lastIndex = i;
        valeur = libre.exec(h)?.[0] || '';
        i += valeur.length;
      }
    }
    attrs[cle] ??= valeur;
  }
  return null;
}

const VIDES = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
// Sans contenu imbriqué : balise vide, ou <script> et <style> dont le corps est masqué.
const SANS_PROFONDEUR = new Set([...VIDES, 'script', 'style']);
const SOEURS = { li: ['li'], option: ['option'], p: ['p'], dt: ['dt', 'dd'], dd: ['dt', 'dd'], tr: ['td', 'th', 'tr'], td: ['td', 'th'], th: ['td', 'th'] };

// Balises HTML : nombre, profondeur d'imbrication la plus grande, scripts et
// feuilles liés, pages sœurs liées, formulaires, adresses de navigation et d'envoi.
function releverHtml(h, debuts) {
  let balises = 0, profondeur = 0, formulaires = 0, pages = 0;
  const pile = [], ouverts = new Map(), scripts = [], styles = [], liens = new Set(), actions = new Set();
  const depiler = () => { const n = pile.pop(); ouverts.set(n, ouverts.get(n) - 1); return n; };
  const enLigne = [], debut = /<!--|<(\/?)([a-zA-Z][\w:-]*)(?=[\t\n\f\r />])/g;
  const fins = { script: /<\/script(?=[\t\n\f\r />])/ig, style: /<\/style(?=[\t\n\f\r />])/ig };
  let r;
  while ((r = debut.exec(h))) {
    if (r[0] === '<!--') {
      const fin = h.indexOf('-->', debut.lastIndex);
      if (fin < 0) break;
      debut.lastIndex = fin + 3;
      continue;
    }
    const balise = attributsHtml(h, debut.lastIndex);
    if (!balise) break;
    const { attrs, fin } = balise;
    debut.lastIndex = fin;
    const nom = r[2].toLowerCase();
    if (r[1]) { if (ouverts.get(nom)) while (depiler() !== nom); continue; }
    balises++;
    const { src, href, rel, action } = attrs;
    if (nom === 'script' || nom === 'style') {
      if (nom === 'script' && src) scripts.push(src);
      // Sauter le corps sans interpréter les balises qu'il pourrait contenir.
      const fermeture = fins[nom];
      fermeture.lastIndex = fin;
      const f = fermeture.exec(h);
      if (!f) break;
      debut.lastIndex = f.index;
      if (nom === 'script' && src === undefined) {
        const type = (attrs.type || '').trim().toLowerCase();
        // Les blocs de données (importmap, JSON…) ne sont pas du code exécuté par la page.
        if (!type || type === 'module' || /^(?:text|application)\/(?:java|ecma)script(?:;|$)/.test(type)) {
          enLigne.push(h.slice(fin, f.index));
          debuts?.push(fin);
        }
      }
    } else if (nom === 'link') {
      if (href && rel && rel.toLowerCase().split(/[\t\n\f\r ]+/).includes('stylesheet')) styles.push(href);
    } else if (nom === 'a') {
      if (href && /^[.\w@/~][\w\-./?=&%@:+~#]*$/.test(href) && !/^#/.test(href)) {
        liens.add(href);
        if (/\.html?($|[?#])/i.test(href)) pages++;
      }
    } else if (nom === 'form') {
      formulaires++;
      const u = action?.split(/[?#]/)[0];
      if (u && /^(?!\/\/)[\w\-./@]+$/.test(u)) {
        if (u.startsWith('/') && !FICHIER_PHP.test(u)) liens.add(u);
        actions.add(u);
      }
    }
    if (SANS_PROFONDEUR.has(nom)) continue;
    // Fin implicite : <li>, <p>, <td>… un frère de même nom ferme l'élément ouvert.
    for (const s of SOEURS[nom] || []) if (pile[pile.length - 1] === s) depiler();
    pile.push(nom);
    ouverts.set(nom, (ouverts.get(nom) || 0) + 1);
    if (pile.length > profondeur) profondeur = pile.length;
  }
  return { balises, profondeur, formulaires, pages, scripts, styles, enLigne, actions, liens: [...liens].slice(0, 40) };
}

// ---- Extraction, une fonction par langue -------------------------------------------

function extrairePhp(texte, signaler, chemin) {
  const blade = chemin.endsWith('.blade.php');
  if (blade) texte = sansCommentaires(texte, true);
  const html = [];
  const a = masquerPhp(texte, true, html), b = masquerPhp(texte, false, null);
  const m = a.m, code = b.m;
  const e = { lang: 'php', lignes: compterLignes(texte) };
  vuesPhp(e, m, code, blade && html.join('\n'));
  const fermeture = fermetures(m), parentheseFermante = parentheses(m);
  // Types nommés (classe, interface, trait, enum). « new class » (classe anonyme) et « ::class » n'en sont pas.
  const types = [], utilise = new Set();
  for (const [pos, entete, nom, o] of entetes(m, /(?<![\w$\\>])(?:(?:abstract|final|readonly)\s+){0,3}(?:class|interface|trait|enum)\s+([\p{L}_][\p{L}\p{N}_]*)/gu)) {
    signaler?.(nom, pos, 'type');
    types.push([nom, o, fermeture(o), pos]);
    for (const x of entete.matchAll(/\b(?:extends|implements)\s+((?:\\?[\p{L}_][\p{L}\p{N}_]*\s*,\s*)*\\?[\p{L}_][\p{L}\p{N}_]*)/gu)) for (const n of x[1].split(',')) utilise.add(n.trim());
  }
  // Fonctions nommées : dans le corps d'un type, ce sont des méthodes ; dans le corps d'une autre fonction, des fermetures.
  const candidats = [], declarations = new Set();
  for (const r of m.matchAll(/(?<![\w$>:])function\s*(?:&\s*)?([\p{L}_][\p{L}\p{N}_]*)\s*\(/gu)) {
    const p = parentheseFermante(r.index + r[0].length - 1), corps = p < 0 ? -1 : debutCorps(m, p + 1, fermeture);
    candidats.push({ nom: r[1], pos: r.index, fin: corps < 0 ? -1 : fermeture(corps) });
    declarations.add(r.index + r[0].lastIndexOf(r[1]));
  }
  candidats.sort((x, y) => x.pos - y.pos);
  const ouvertes = [], declares = [], dansType = dansPlages(types.map(([, o, f]) => [o, f]));
  let methodes = 0, fonctions = 0;
  for (const c of candidats) {
    while (ouvertes.length && ouvertes[ouvertes.length - 1] < c.pos) ouvertes.pop();
    if (ouvertes.length) continue;
    const methode = dansType(c.pos);
    signaler?.(c.nom, c.pos, methode ? 'methode' : 'fonction');
    if (methode) methodes++;
    else { fonctions++; declares.push(c.nom.toLowerCase()); }
    if (c.fin >= 0) ouvertes.push(c.fin);
  }
  const dans = pleins(m);
  const ns = /(?<![\w$\\])namespace\s+([\p{L}_][\p{L}\p{N}_\\]*)\s*[;{]/u.exec(m);
  // Classes employées : instanciation, type d'un paramètre, type de retour, appel statique, attribut.
  // Les noms acceptent les lettres accentuées (Modèle, Clé…).
  const ID = '[\\p{L}_][\\p{L}\\p{N}_]*', QUALIFIE = '(' + '\\\\?' + ID + '(?:\\\\' + ID + ')*' + ')';
  for (const re of [new RegExp(`\\bnew\\s+${QUALIFIE}`, 'gu'), new RegExp(`\\binstanceof\\s+${QUALIFIE}`, 'gu'), new RegExp(`\\bcatch\\s*\\(\\s*${QUALIFIE}`, 'gu'), new RegExp(`[(,]\\s*\\??${QUALIFIE}\\s+\\$`, 'gu'), new RegExp(`\\)[ \\t]*:[ \\t]*\\??${QUALIFIE}[ \\t]*(?=[{;]|=>|$)`, 'gmu'), new RegExp(`\\b(?:public|protected|private)\\s+(?:static\\s+)?(?:readonly\\s+)?\\??${QUALIFIE}\\s+\\$`, 'gu'), new RegExp(`(?<![\\w$\\\\>])${QUALIFIE}::`, 'gu'), new RegExp(`#[\\[(]\\s*${QUALIFIE}`, 'gu')]) {
    for (const r of m.matchAll(re)) if (!CLES_PHP.has(r[1].toLowerCase()) && !NOYAU_PHP.has(r[1].toLowerCase())) utilise.add(r[1].replace(/^\\+/, ''));
  }
  // Appels de fonction (le nom des fonctions du projet suffit : les autres ne donnent aucun lien).
  // Une déclaration n'est pas un appel.
  const appels = new Set(), locales = new Set(declares);
  for (const r of m.matchAll(/(?<![\w$>:\\])([\p{L}_][\p{L}\p{N}_]*)\s*\(/gu)) if (!declarations.has(r.index) && !CLES_PHP.has(r[1].toLowerCase()) && !locales.has(r[1].toLowerCase())) appels.add(r[1].toLowerCase());
  // Alias d'importation (« use App\Base as B; », « use App\{A, B as C}; », traits) : nom employé -> nom complet,
  // tout en minuscules (PHP ne distingue pas la casse des noms de type). Une fermeture « function () use ($x) »
  // n'a pas de nom après « use » : ignorée.
  const alias = {};
  const lier = (fqn, court) => { alias[(court || fqn.slice(fqn.lastIndexOf('\\') + 1)).toLowerCase()] = fqn.toLowerCase(); };
  for (const r of m.matchAll(/(?<![\w$\\])use\s+(?:(?:function|const)\s+)?\\*([\p{L}_][\p{L}\p{N}_\\]*)(?<!\\)(?:\\\{([^{}]*)\}|(?:\s+as\s+([\p{L}_][\p{L}\p{N}_]*))?)\s*[;,{]/gu)) {
    if (r[2] === undefined) lier(r[1], r[3]);
    else for (const n of r[2].split(',')) { const mm = /^\s*([\p{L}_][\p{L}\p{N}_\\]*)\s*(?:as\s+([\p{L}_][\p{L}\p{N}_]*))?/u.exec(n); if (mm) lier(r[1] + '\\' + mm[1], mm[2]); }
  }
  // Inclusions : [littéral, niveaux au-dessus du dossier du fichier, depuis la racine du projet].
  const includes = [];
  for (const r of code.matchAll(/\b(?:include|require)(?:_once)?\b\s*\(?\s*([^;]{1,240});/g)) {
    const lits = [...r[1].matchAll(/['"]([^'"]+?\.(?:php|inc|html?|tpl|phtml))['"]/gi)];
    if (!lits.length) continue;
    const expr = r[1], lit = lits[lits.length - 1][1];
    const profonde = (expr.match(/dirname\s*\(/g) || []).length + (expr.match(/dirname\s*\([^)]*,\s*(\d+)/g) || []).reduce((n, s) => n + Number(/(\d+)\s*$/.exec(s)[1]) - 1, 0);
    includes.push([lit.replace(/^\/+/, ''), /__DIR__|__FILE__/.test(expr) ? profonde : 0, /DOCUMENT_ROOT/.test(expr) || (!/__DIR__|__FILE__/.test(expr) && lit.startsWith('/'))]);
  }
  const chemins = routesPhp(code, m, parentheseFermante, e);
  e.classes = types.length; e.methodes = methodes; e.fonctions = fonctions;
  if (ns) e.ns = ns[1];
  if (types.length) e.types = types.map(([n]) => (ns ? ns[1] + '\\' : '') + n);
  if (utilise.size) e.utilise = [...utilise];
  if (appels.size) e.appels = [...appels];
  if (declares.length) e.def = declares;
  if (Object.keys(alias).length) e.alias = alias;
  if (includes.length) e.includes = includes;
  e.tests = compter(/\bfunction\s+test[\p{L}\p{N}_]*\s*\(/gu, m) || (/@test\b|#\[Test\b/.test(texte) || /extends\s+(?:\\?[\w\\]*\\)?TestCase\b/.test(m) ? 1 : 0);
  e.branchements = compter(BRANCHEMENTS, m);
  e.externes = compter(/\bfile_get_contents\s*\(\s*['"]https?:|\bcurl_(?:exec|init)\b|new\s+SoapClient\b|\bfsockopen\b|\bGuzzleHttp\\|\bwp_remote_(?:get|post|request)\b|\bstream_socket_client\b|->(?:request|get|post)\s*\(\s*['"](?:https?:|GET\b|POST\b|PUT\b|DELETE\b|PATCH\b)/g, code);
  const urls = urlsDesChaines(a.chaines);
  if (html.length) {
    // Un passage en PHP peut couper un même script. Ses fonctions et branchements ne sont pas ceux du PHP.
    const r = releverHtml(html.join('\n'));
    if (r.enLigne.length) {
      const js = scriptsIntegres(r.enLigne);
      if (js.imports) e.jsEnLigne = { imports: js.imports, differes: js.differes, noms: js.noms };
      for (const k of ['dom', 'fetch', 'evenements']) if (js[k]) e[k] = js[k];
      for (const u of js.urls || []) urls.add(u);
      for (const u of js.demandes || []) r.actions.add(u);
    }
    if (r.actions.size) e.demandes = [...r.actions];
    e.balises = r.balises; e.hors = a.hors; e.dans = dans;
    if (r.profondeur) e.profondeur = r.profondeur;
    if (r.formulaires) e.formulaires = r.formulaires;
    if (r.scripts.length) e.scripts = r.scripts;
    if (r.styles.length) e.styles = r.styles;
    if (r.liens.length) e.liens = r.liens;
  }
  // Une adresse d'inclusion relative (« dirname(__DIR__) . '/vendor/init.php' ») n'est pas une adresse web.
  for (const inc of includes) { urls.delete('/' + inc[0]); urls.delete(inc[0]); }
  if (urls.size) e.urls = [...urls];
  Object.assign(e, sqlDesChaines(a.chaines));
  laravel(e, m, code, fermeture);
  if (m.includes('#[')) attributsPhp(e, m, code, types, candidats, chemins);
  if (chemins.size) { e.routes = chemins.size; e.chemins = [...chemins]; }
  return e;
}

// Noms qu'une instruction import / export … from / require fait entrer : « import x, { a, b as c } from »
// en vaut 3, « import * as ns » 1 ; un import sans nom (effet de bord, import(), require) en vaut 1.
function nomsImportes(instruction) {
  const m = instruction.match(/^(?:import|export)\s*(?:type\s+)?([\s\S]*?)from\s*['"]/);
  if (!m) return 1;
  let n = 0;
  // Sans « } » après le premier « { », le motif relirait la clause depuis chaque « { ».
  const bloc = m[1].indexOf('{'), ferme = bloc >= 0 && m[1].lastIndexOf('}') > bloc;
  const clause = !ferme ? m[1] : m[1].replace(/\{([^}]*)\}/, (_, dedans) => { n += dedans.split(',').filter((s) => s.trim()).length; return ' '; });
  n += clause.replace(/\bas\s+[\w$]+/g, ' ').split(/[\s,]+/).filter(Boolean).length;
  return Math.max(1, n);
}

// Instructions qui nomment un autre fichier : [texte de l'instruction, chemin, position]. « import … from 'x' »,
// « import 'x' », « export … from 'x' », « import('x') », « require('x') ». La clause d'un import ne se
// cherche pas par motif : chaque « import » sans « from » relirait la suite du fichier. La fin d'une
// suite de caractères de clause, et le « from » qui la termine, sont relevés une fois pour toute la suite.
function* instructionsImport(code) {
  const tetes = /\b(?:(import|export)|require|import\.resolve)/g;
  const clause = /[\w$*{},\s]*/y, blancs = /\s*/y;
  const appel = /\s*\(\s*(['"])([^'"\n]+)\1/y, chaine = /(['"])([^'"\n]+)\1/y;
  const lire = (re, i) => { re.lastIndex = i; return re.exec(code); };
  let finClause = -1, from = -1, t;
  while ((t = tetes.exec(code))) {
    const apres = t.index + t[0].length;
    let r = t[1] === 'export' ? null : lire(appel, apres);
    if (!r && !t[1]) continue;
    if (!r) {
      if (apres > finClause) {
        lire(clause, apres);
        finClause = clause.lastIndex;
        let k = finClause;
        while (k > apres && /\s/.test(code[k - 1])) k--;
        from = code.startsWith('from', k - 4) ? k - 4 : -1;
      }
      // Sans « from » : « import 'x' » et « import type 'x' » seulement.
      let sans = false;
      if (t[1] === 'import') {
        lire(blancs, apres);
        let k = blancs.lastIndex;
        if (code.startsWith('type', k) && /\s/.test(code[k + 4] || '')) { lire(blancs, k + 4); k = blancs.lastIndex; }
        sans = k === finClause;
      }
      if (sans || from > apres) r = lire(chaine, finClause);
    }
    if (!r) continue;
    tetes.lastIndex = r.index + r[0].length;
    yield [code.slice(t.index, tetes.lastIndex), r[2], t.index];
  }
}

// Parenthèses suivies d'un bloc sans être les paramètres d'une fonction.
const CONTROLE_JS = /(?<![\w$.])(?:if|for|while|switch|catch|with|await)\s*$/;
const PARAMETRES_JS = /(?<![\w$.])function\s*(?:\*\s*)?[\w$]*\s*$/;

// Celles de `positions` (croissantes) écrites dans une fonction : corps entre accolades ou flèche sans accolades.
// Une fonction appelée là où elle est écrite, « (() => { … })() », s'exécute au chargement : elle ne compte pas.
// Une seule passe sur m (littéraux masqués) ; `code` (littéraux visibles, mêmes positions) dit où une ligne finit
// une instruction sans « ; ». Dans le doute, la position est dite hors de toute fonction.
function dansFonctionJs(m, code, positions) {
  const trouvees = new Set();
  if (!positions.length) return trouvees;
  const fermeture = fermetures(m), appelee = /\s*\)?\s*(?:\(|\.(?:call|apply)\s*\()/y;
  const jetons = /[(){}[\],;]|=>|\?[?.]|\?(?!\s*[:),\]])|\n\s*/g, corps = new Set();
  // Un cadre par « ( », « [ » ou « { » ouvert ; `fleche` : une flèche sans accolades y court encore.
  const pile = [{ bloc: true, fonction: false, fleche: false, ternaire: false, controle: false }];
  let dedans = 0, k = 0, j;
  const poser = (cadre, vrai) => { if (cadre.fleche !== vrai) { cadre.fleche = vrai; dedans += vrai ? 1 : -1; } };
  const relever = (jusque) => { for (; k < positions.length && positions[k] < jusque; k++) if (dedans) trouvees.add(positions[k]); };
  while (k < positions.length && (j = jetons.exec(m))) {
    const i = j.index, c = j[0], haut = pile[pile.length - 1];
    relever(i);
    if (c === '(' || c === '[' || c === '{') {
      // Les valeurs par défaut des paramètres sont lues à l'appel, comme le corps (pas celles d'une flèche ou d'une méthode).
      let fonction = c === '{' ? corps.has(i) : c === '(' && PARAMETRES_JS.test(m.slice(Math.max(0, i - 80), i));
      if (fonction && c === '{') { appelee.lastIndex = fermeture(i) + 1; fonction = !appelee.test(m); }
      if (fonction) dedans++;
      pile.push({ bloc: c === '{', fonction, fleche: false, ternaire: false, controle: c === '(' && CONTROLE_JS.test(m.slice(Math.max(0, i - 20), i)) });
    } else if (c === ')' || c === ']' || c === '}') {
      if (pile.length === 1) continue;
      poser(haut, false);
      if (haut.fonction) dedans--;
      pile.pop();
      if (c !== ')' || haut.controle) continue;
      // Après « cond ? f(x) », les deux-points n'annoncent pas un type de retour.
      const o = debutCorps(m, i + 1, fermeture);
      if (o >= 0 && (!pile[pile.length - 1].ternaire || !m.slice(i + 1, o).trim())) corps.add(o);
    } else if (c === '=>') {
      let o = i + 2;
      while (o < m.length && /\s/.test(m[o])) o++;
      // Un littéral masqué peut précéder l'accolade : le corps est alors ce littéral.
      if (m[o] === '{' && !code.slice(i + 2, o).trim()) corps.add(o); else poser(haut, true);
    } else if (c === ',' || c === ';') { poser(haut, false); haut.ternaire = false; }
    else if (c === '?') haut.ternaire = true;
    else if (c[0] === '\n' && haut.bloc && (haut.fleche || haut.ternaire)) {
      let a = i - 1, b = i + 1;
      while (a >= 0 && /\s/.test(code[a])) a--;
      while (b < code.length && /\s/.test(code[b])) b++;
      if (/[\w$)\]}'"`>]/.test(code[a] || '') && !code.startsWith('=>', a - 1) && /[\w$'"`@]/.test(code[b] || '')) { poser(haut, false); haut.ternaire = false; }
    }
  }
  relever(Infinity);
  return trouvees;
}

// « import type … from » et « export type … from » (TypeScript, Flow) : effacés à l'exécution. « import type from 'x' »
// importe un nom qui s'appelle « type ».
const IMPORT_DE_TYPES = /^(?:import|export)\s+type(?:\s*[{*]|\s+(?!from\s*['"])[\w$])/;

// « import { type A, type B as C } from », « export { type A } from » : rien que des types, marqués un par un.
// « { type as x } » importe une valeur qui s'appelle « type » ; « import {} from » charge le fichier.
const ACCOLADES_SEULES = /^(?:import|export)\s*\{([^}]*)\}\s*from\b/;
function typesUnParUn(instruction) {
  const noms = (ACCOLADES_SEULES.exec(instruction)?.[1] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return noms.length > 0 && noms.every((s) => /^type\s+(?!as\s+[\w$]+$)[\w$]/.test(s));
}

const LITTERAL_JS = String.raw`(?:'[^'\\\n]*'|"[^"\\\n]*")`;
const litterauxJs = (s) => s.match(new RegExp(LITTERAL_JS, 'g')).map((l) => l.slice(1, -1));
const IMPORT_SCRIPTS = new RegExp(String.raw`(?<![\w$.]|\bfunction\s)(?:(?:self|globalThis)\.)?importScripts\s*\(\s*(${LITTERAL_JS}\s*(?:,\s*${LITTERAL_JS}\s*)*)(?:,\s*)?\)`, 'g');

function releverImportsJs(code, m, e) {
  // `noms` : combien de noms chaque fichier importé fournit (« import { a, b } » en vaut 2, deux
  // instructions s'additionnent) ; il règle la cadence des impulsions du lien (analyzer/liens.js).
  // Seuls les comptes supérieurs à 1 sont gardés : le reste vaut 1.
  // `differes` : les fichiers dont aucun import n'est exécuté au chargement — import(), sauf attendu par un « await »
  // hors de toute fonction ; require() dans une fonction ; import de types.
  // `typesUnParUn` : ceux d'entre eux que TypeScript charge quand même sous « verbatimModuleSyntax », où
  // « import { type A } from 'a' » devient « import {} from 'a' » (vérifié avec TypeScript 5.9) ; liens.js tranche.
  const imports = new Set(), noms = {}, statiques = new Set(), appels = [], marques = new Set();
  for (const [instruction, spec, position] of instructionsImport(code)) {
    if (/^(?:import|require)\s*\(/.test(instruction)) appels.push([position, spec, instruction[0] === 'i' && !/\bawait\s*$/.test(code.slice(Math.max(0, position - 20), position))]);
    else if (typesUnParUn(instruction)) marques.add(spec);
    else if (!IMPORT_DE_TYPES.test(instruction)) statiques.add(spec);
    if (imports.has(spec)) noms[spec] = (noms[spec] || 1) + nomsImportes(instruction); else { imports.add(spec); const n = nomsImportes(instruction); if (n > 1) noms[spec] = n; }
  }
  // « importScripts('x.js', 'y.js') » d'un worker : relatif au fichier, même sans « ./ ».
  for (const r of code.matchAll(IMPORT_SCRIPTS)) {
    if (m[r.index] !== code[r.index]) continue;
    for (const s of litterauxJs(r[1])) {
      const u = s.split(/[?#]/)[0];
      if (!u || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(u)) continue;
      const spec = /^\.{0,2}\//.test(u) ? u : './' + u;
      imports.add(spec); appels.push([r.index, spec, false]);
    }
  }
  const places = appels.filter(([, spec, differe]) => !differe && !statiques.has(spec));
  const dedans = dansFonctionJs(m, code, places.map(([position]) => position));
  for (const [position, spec] of places) if (!dedans.has(position)) statiques.add(spec);
  const differes = [...imports].filter((spec) => !statiques.has(spec));
  if (Object.keys(noms).length) e.noms = noms;
  if (imports.size) e.imports = [...imports];
  if (differes.length) e.differes = differes;
  const aTrancher = differes.filter((spec) => marques.has(spec));
  if (aTrancher.length) e.typesUnParUn = aTrancher;
}

// Fichiers désignés depuis le dossier du script par un chemin écrit en clair : « path.join(__dirname, 'a', 'b.html') »
// (join ou resolve, import.meta.dirname compris), « __dirname + '/a.py' », « new URL('./a.js', import.meta.url) ».
// Un morceau variable, et rien n'est relevé. Une constante intermédiaire (« path.join(RACINE, … ) ») : releverDepuisRacine.
const ICI_JS = String.raw`(?<![\w$.])(?:__dirname|import\.meta\.dirname)`;
const CHEMIN_JOINT = new RegExp(String.raw`(?<![\w$])(join|resolve)\s*\(\s*${ICI_JS}\s*((?:,\s*${LITTERAL_JS}\s*)+)(?:,\s*)?\)`, 'g');
const CHEMIN_AJOUTE = new RegExp(String.raw`${ICI_JS}\s*\+\s*(${LITTERAL_JS})(?!\s*(?:\+|\.\s*\w))`, 'g');
const CHEMIN_URL = new RegExp(String.raw`(?<![\w$.])new\s+URL\s*\(\s*(${LITTERAL_JS})\s*,\s*import\.meta\.url\s*(?:,\s*)?\)`, 'g');

function releverDesignes(code, m) {
  const designes = new Set();
  // Un appel cité dans une chaîne est visible dans `code`, masqué dans `m`.
  const reel = (r) => m[r.index] === code[r.index];
  for (const r of code.matchAll(CHEMIN_JOINT)) {
    const morceaux = litterauxJs(r[2]);
    // resolve('/x') repart de la racine du disque ; join('/x') reste sous le dossier.
    if (reel(r) && !(r[1] === 'resolve' && morceaux.some((s) => s.startsWith('/')))) designes.add(morceaux.join('/'));
  }
  for (const r of code.matchAll(CHEMIN_AJOUTE)) if (reel(r) && r[1][1] === '/') designes.add(r[1].slice(2, -1));
  for (const r of code.matchAll(CHEMIN_URL)) {
    const u = r[1].slice(1, -1).split(/[?#]/)[0];
    if (reel(r) && u && !/^(?:[a-z][\w+.-]*:|\/)/i.test(u)) designes.add(u);
  }
  return designes;
}

// Fichiers peut-être désignés depuis la racine du projet : une chaîne entière (« ['node', 'src/x/traiter.js'] »), ou les
// morceaux joints, au besoin à une base que l'analyseur ne connaît pas (« path.join(RACINE, 'src', 'x.js') »). Il faut au moins un
// dossier et une extension ; liens.js ne garde que le chemin exact d'un fichier. Une chaîne ajoutée à une autre, l'argument
// d'un join, resolve, URL ou importScripts, et un import ne sont pas lus comme une chaîne entière.
const DEPUIS_RACINE = /^(?!\.\/[^/]*$)(?:[^\s\\/:*?"'<>|#{}]+\/)+[^\s\\/:*?"'<>|#{}]+\.\w{1,10}$/;
const BASE_INCONNUE = new RegExp(String.raw`(?<![\w$])(?:join|resolve)\s*\(\s*(?:(?!__dirname\b|import\.meta\b)(?:process\.cwd\(\s*\)|[A-Za-z_$][\w$.]*)\s*,\s*)?(${LITTERAL_JS}\s*(?:,\s*${LITTERAL_JS}\s*)*)(?:,\s*)?\)`, 'g');
const APPEL_A_BASE = /(?<![\w$])(?:join|resolve|URL|importScripts)\s*\(/g;

function releverDepuisRacine(code, m, positions, parentheseFermante, imports) {
  const trouves = new Set();
  const relever = (s) => { if (DEPUIS_RACINE.test(s) && !/(?:^|\/)\.\.\//.test(s)) trouves.add(s.replace(/^\.\//, '')); };
  for (const r of code.matchAll(BASE_INCONNUE)) {
    const morceaux = litterauxJs(r[1]);
    if (m[r.index] === code[r.index] && !morceaux.some((s) => s.startsWith('/'))) relever(morceaux.join('/'));
  }
  const plages = [];
  for (const r of m.matchAll(APPEL_A_BASE)) {
    const o = r.index + r[0].length - 1, f = parentheseFermante(o);
    if (f >= 0) plages.push([o, f]);
  }
  const dansAppel = dansPlages(plages);
  for (const [de, a] of positions) {
    const s = code.slice(de + 1, a - 1);
    if (dansAppel(de) || !DEPUIS_RACINE.test(s) || imports.has(s)) continue;
    let i = de - 1, j = a;
    while (i >= 0 && /\s/.test(code[i])) i--;
    while (j < code.length && /\s/.test(code[j])) j++;
    if (code[i] !== '+' && code[j] !== '+' && code[j] !== '.') relever(s);
  }
  return trouves;
}

// Les exports directs et les réexports (« export { handler as GET } ») doivent être
// au niveau du module. Le masque écarte les exemples dans les chaînes et commentaires.
const VERBE_HTTP = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
function exporteRoute(m, prof, fermeture, pages) {
  for (const r of m.matchAll(/(?<![\w$.])export\b\s*(?:(default)\b|(?:(?:async\s+)?function|const|let|var)\s+([\w$]+)|(?:(const|let|var)\s*)?\{)/g)) {
    if (prof[r.index]) continue;
    if (!r[0].endsWith('{')) {
      if (pages ? r[1] : VERBE_HTTP.test(r[2])) return true;
      continue;
    }
    const debut = r.index + r[0].length, fin = fermeture(debut - 1);
    // Dans « export const { GET, POST } = … », c'est le nom local qui est exporté.
    const motif = r[3] ? /^(?:[\w$]+\s*:\s*)?([\w$]+)$/ : /^(?:[\w$]+\s+as\s+)?([\w$]+)$/;
    for (const item of m.slice(debut, fin).split(',')) {
      const nom = motif.exec(item.trim())?.[1];
      if (pages ? nom === 'default' : VERBE_HTTP.test(nom)) return true;
    }
  }
  return false;
}

function routeDuFichier(chemin, m, prof, fermeture) {
  if (!/\.[jt]sx?$/.test(chemin) || chemin.endsWith('.d.ts')) return;
  const dossiers = chemin.split('/'), nom = dossiers.pop();
  // Remonter depuis le fichier pour retenir la dernière racine pertinente du monorepo.
  for (let i = dossiers.length - 1; i >= 0; i--) {
    const app = dossiers[i] === 'app' && /^route\.[jt]s$/.test(nom);
    const kit = dossiers[i] === 'routes' && dossiers[i - 1] === 'src' && /^\+server\.[jt]s$/.test(nom);
    const pages = dossiers[i] === 'pages' && dossiers[i + 1] === 'api';
    if (!app && !kit && !pages) continue;
    if (!exporteRoute(m, prof, fermeture, pages)) return;
    const parties = dossiers.slice(i + 1);
    if (pages && !/^index\.[jt]sx?$/.test(nom)) parties.push(nom.slice(0, nom.lastIndexOf('.')));
    const segments = [];
    let obligatoire = false;
    for (const s of parties) {
      if (!pages && (/^\(.+\)$/.test(s) || (app && s.startsWith('@')))) continue;
      if (app && s.startsWith('_')) return;
      if (/^\[\.\.\.[^\]]+\]$|^\[\[\.\.\.[^\]]+\]\]$/.test(s)) {
        obligatoire = !kit && !s.startsWith('[[');
        segments.push('*');
      } else segments.push(s.replace(/^\[([^\]]+)\]$/, '{$1}'));
    }
    return { adresse: '/' + segments.join('/'), obligatoire };
  }
}

function extraireJs(texte, signaler, chemin = '') {
  const a = masquerJs(texte, true), b = masquerJs(texte, false);
  const m = a.m, code = b.m;
  const e = { lang: 'js', lignes: compterLignes(texte) };
  vuesExpress(e, m, code);
  const prof = profondeurs(m);
  // Classes nommées et leurs méthodes (deux syntaxes : « nom(…) { » et « nom = (…) => »).
  const fermeture = fermetures(m), parentheseFermante = parentheses(m);
  const classes = [];
  for (const [pos, , nom, o] of entetes(m, /(?<![\w$.])(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g)) {
    classes.push([nom, o, fermeture(o), pos]);
    signaler?.(nom, pos, 'type');
  }
  // Une méthode est à la profondeur du corps de sa classe. Le fichier n'est lu qu'une fois par motif,
  // jamais classe par classe : deux classes de même profondeur ne se chevauchent pas.
  let methodes = 0;
  for (const motif of [METHODE_JS, PROP_FLECHEE]) {
    const trouves = new Map();
    const relever = (q) => trouves.set(q.index + q[0].lastIndexOf(q[1]), q[1]);
    // Le corps peut commencer sur la ligne de l'accolade, où « ^ » ne passe pas.
    const enTete = new RegExp(motif.source.slice(1), 'y');
    const garder = (q) => { if (motif !== METHODE_JS || !MOTS_METHODE.has(q[1])) relever(q); };
    for (const [, o] of classes) { enTete.lastIndex = o + 1; const q = enTete.exec(m); if (q) garder(q); }
    if (classes.length) for (const q of m.matchAll(motif)) garder(q);
    const derniere = new Map();
    let k = 0;
    for (const pos of [...trouves.keys()].sort((x, y) => x - y)) {
      while (k < classes.length && classes[k][1] < pos) { derniere.set(prof[classes[k][1]], classes[k][2]); k++; }
      if (pos < (derniere.get(prof[pos]) ?? -1)) {
        methodes++;
        signaler?.(trouves.get(pos), pos, 'methode');
      }
    }
  }
  // Fonctions nommées hors d'une classe et hors du corps d'une autre fonction.
  const candidats = [];
  for (const r of m.matchAll(/(?<![\w$.])(?:async\s+)?function\s*(?:\*\s*)?([A-Za-z_$][\w$]*)\s*\(/g)) {
    const p = parentheseFermante(r.index + r[0].length - 1), corps = p < 0 ? -1 : debutCorps(m, p + 1, fermeture);
    candidats.push({ nom: r[1], pos: r.index, fin: corps < 0 ? -1 : fermeture(corps), motCle: true });
  }
  for (const r of m.matchAll(FLECHEE)) {
    const fin = r.index + r[0].length, bloc = /^\s*\{/.exec(m.slice(fin, fin + 60));
    candidats.push({ nom: r[1], pos: r.index, fin: bloc ? fermeture(fin + bloc[0].length - 1) : -1, motCle: false });
  }
  candidats.sort((x, y) => x.pos - y.pos);
  const ouvertes = [], dansClasse = dansPlages(classes.map(([, o, f]) => [o, f]));
  let fonctions = 0;
  for (const c of candidats) {
    while (ouvertes.length && ouvertes[ouvertes.length - 1] < c.pos) ouvertes.pop();
    if (ouvertes.length) continue;
    if (dansClasse(c.pos)) {
      if (c.motCle) { methodes++; signaler?.(c.nom, c.pos, 'methode'); }
      continue;
    }
    signaler?.(c.nom, c.pos, 'fonction');
    fonctions++;
    if (c.fin >= 0) ouvertes.push(c.fin);
  }
  releverImportsJs(code, m, e);
  const designes = releverDesignes(code, m);
  if (designes.size) e.designes = [...designes];
  const depuisRacine = releverDepuisRacine(code, m, a.positions, parentheseFermante, new Set(e.imports));
  montagesExpress(code, m, e);
  const chemins = new Set(), groupes = new Map(), autres = new Set();
  const locaux = prefixesJs(code, m, prof, parentheseFermante);
  const options = routesDecorateurs(code, m, prof, parentheseFermante, classes, autres);
  for (const r of code.matchAll(ROUTES_JS)) {
    const [, nom, chaine, , chemin, , path] = r;
    const fin = r.index + r[0].length;
    if (m[r.index] !== code[r.index] || options.has(r.index)) continue;
    if (path && (SORTANT_AVANT.test(code.slice(Math.max(0, r.index - 200), r.index)) || SORTANT_APRES.test(code.slice(fin, fin + 200)))) continue;
    // Dans le masque, un commentaire placé après l'adresse ne compte que pour des blancs.
    ADRESSE_CALCULEE.lastIndex = SANS_GESTIONNAIRE.lastIndex = fin;
    if (ADRESSE_CALCULEE.test(m) || (nom && !chaine && SANS_GESTIONNAIRE.test(m))) continue;
    const prefixe = locaux.get(nom);
    if (!prefixe && CLIENT_JS.test(nom)) continue;
    if (chaine) {
      VERBE_EXPRESS.lastIndex = fin;
      if (!nom || !VERBE_EXPRESS.test(code) || chemin.includes('${')) continue;
    }
    chemins.add(joindreRoute(prefixe, chemin ?? path));
    if (nom) {
      if (!groupes.has(nom)) groupes.set(nom, prefixe ? { nom, prefixe, chemins: [] } : { nom, chemins: [] });
      groupes.get(nom).chemins.push(chemin);
    } else autres.add(chemin ?? path);
  }
  releverRoutesVerbe(code, m, prof, fermeture, autres);
  const route = routeDuFichier(chemin, m, prof, fermeture);
  if (route) { e.routeFichier = route; autres.add(route.adresse); }
  for (const chemin of autres) chemins.add(chemin);
  if (groupes.size) {
    e.routeurs = [...groupes.values()];
    if (autres.size) e.horsRouteurs = [...autres];
    const exp = /\b(?:module\.exports\s*=|export\s+default\b)\s*([\w$]+)[ \t]*(?=;|$)/m.exec(m);
    if (exp) e.exportRouteur = exp[1];
  }
  const demandes = releverDemandes(texte, m, prof, fermeture);
  const urls = urlsDesChaines(a.chaines);
  // Le chemin brut ne doit pas créer un lien « path » à la racine quand plusieurs pages sont candidates.
  for (const u of demandes) if (FICHIER_PHP.test(u)) depuisRacine.delete(u.replace(/^\.\//, ''));
  if (depuisRacine.size) e.depuisRacine = [...depuisRacine];
  e.classes = classes.length; e.methodes = methodes; e.fonctions = fonctions;
  if (chemins.size) { e.routes = chemins.size; e.chemins = [...chemins]; }
  if (urls.size) e.urls = [...urls];
  if (demandes.size) e.demandes = [...demandes];
  e.tests = compterTestsJs(code, m, parentheseFermante);
  e.branchements = compter(BRANCHEMENTS, m);
  e.dom = compter(DOM, m);
  e.fetch = compter(FETCH, m) || (demandes.size ? 1 : 0);
  e.evenements = compter(/\baddEventListener\s*\(/g, m) + compter(EVENEMENTS_JS, code);
  e.externes = new Set([...code.matchAll(EXTERNES_JS)].map((r) => r[0].replace(/[?#/].*$/, ''))).size + compter(/\bhttps\.(?:request|get)\s*\(/g, m);
  const marqueurs = compter(COMPOSANT_JS, m) || compter(/<\/[A-Za-z]/g, m);
  if (marqueurs) e.composant = marqueurs;
  Object.assign(e, sqlDesChaines(a.chaines));
  return e;
}

// Retire les blocs « <nom …>…</nom> » et, pour « !-- », les commentaires ; `corps` reçoit le contenu des blocs, jamais celui des commentaires.
// Une forme dont la fermeture manque n'est plus cherchée : rien de ce qui suit ne la fermerait.
// `balises` reçoit [nom, balise ouvrante], fermée ou non (« <style src="…" /> »).
function retirerBlocs(t, noms, corps, balises, debuts) {
  const restants = new Set(noms), morceaux = [];
  const ouvrants = new RegExp('<(' + noms.map((n) => (n === '!--' ? n : n + '\\b')).join('|') + ')', 'gi');
  let debut = 0, r;
  while (restants.size && (r = ouvrants.exec(t))) {
    const nom = r[1].toLowerCase(), commentaire = nom === '!--';
    if (!restants.has(nom)) continue;
    const ouvrant = commentaire ? r.index + 3 : t.indexOf('>', r.index);
    const fermant = commentaire ? /-->/g : new RegExp('</' + nom + '\\s*>', 'gi');
    if (balises && !commentaire && ouvrant >= 0) balises.push([nom, t.slice(r.index, ouvrant + 1)]);
    fermant.lastIndex = ouvrant + 1;
    const f = ouvrant < 0 ? null : fermant.exec(t);
    if (!f) { restants.delete(nom); continue; }
    if (corps && !commentaire) { corps.push(t.slice(ouvrant + 1, f.index)); debuts?.push(ouvrant + 1); }
    morceaux.push(t.slice(debut, r.index));
    debut = ouvrants.lastIndex = fermant.lastIndex;
  }
  morceaux.push(t.slice(debut));
  return morceaux.join('');
}

// Les fichiers à part d'un composant : « src » d'un <script>, d'un <style> ou d'un <template>
// hors commentaire. Une adresse distante n'est pas un fichier du projet.
function sourcesDeComposant(texte) {
  const balises = [];
  const reste = retirerBlocs(texte, ['!--', 'script', 'style'], null, balises);
  // « [^<>] » : un « <template » jamais refermé ne fait pas relire la fin du fichier.
  for (const r of reste.matchAll(/<template\b[^<>]*>/gi)) balises.push(['template', r[0]]);
  const sources = { script: [], style: [], template: [] };
  for (const [nom, balise] of balises) {
    const r = /\ssrc\s*=\s*(["'])([^"'<>]+)\1/i.exec(balise);
    if (r && !/^(?:[a-z][\w+.-]*:|\/\/)/i.test(r[2])) sources[nom].push(r[2]);
  }
  return sources;
}

// Svelte 5 : seules les propriétés correspondant à un événement sont des écouteurs (« once » ne l'est pas).
const EVENEMENTS_SVELTE = new Set((
  'click dblclick auxclick contextmenu change beforeinput input submit reset invalid select selectstart selectionchange ' +
  'keydown keypress keyup load error focus blur focusin focusout scroll scrollend resize wheel copy cut paste ' +
  'compositionstart compositionupdate compositionend cancel close toggle beforetoggle fullscreenchange fullscreenerror ' +
  'play playing pause ended timeupdate volumechange canplay canplaythrough seeking seeked loadeddata loadedmetadata ' +
  'abort durationchange emptied loadstart progress ratechange stalled suspend waiting ' +
  'mousedown mouseup mousemove mouseenter mouseleave mouseover mouseout ' +
  'pointerdown pointerup pointermove pointerenter pointerleave pointerover pointerout pointercancel gotpointercapture lostpointercapture ' +
  'touchstart touchmove touchend touchcancel drag dragstart dragend dragenter dragleave dragover drop ' +
  'animationstart animationend animationiteration animationcancel transitionstart transitionend transitionrun transitioncancel'
).split(' '));

function compterEvenementsSvelte(t) {
  const balise = /<[a-z][\w:.-]*/gi;
  const attribut = /(?:(on:[a-z][\w-]*)\s*=|on([a-z]+)\s*=\s*(?=[{"'])|\{\s*on([a-z]+)\s*\})/iy;
  let n = 0;
  while (balise.exec(t)) {
    // Ignorer le contenu des valeurs, notamment le « > » des flèches et les {onclick} après « = ».
    let i = balise.lastIndex, profondeur = 0;
    while (i < t.length) {
      const c = t[i];
      if (c === '"' || c === "'" || (profondeur && c === '`')) { i = finChaine(t, i, c); continue; }
      if (c === '{') profondeur++;
      else if (profondeur) { if (c === '}') profondeur--; }
      else if (c === '>') break;
      else if (c === '=') { i++; while (/\s/.test(t[i])) i++; continue; }
      else if (/\s/.test(c)) {
        while (/\s/.test(t[i])) i++;
        attribut.lastIndex = i;
        const r = attribut.exec(t);
        if (r) {
          const nom = (r[2] || r[3] || '').toLowerCase();
          if (r[1] || EVENEMENTS_SVELTE.has(nom) || EVENEMENTS_SVELTE.has(nom.replace(/capture$/, ''))) n++;
        }
        continue;
      }
      i++;
    }
    balise.lastIndex = i + 1;
  }
  return n;
}

// Les scripts sont analysés ensemble. Ramener chaque position dans son bloc d'origine,
// même si les types, les méthodes et les fonctions arrivent dans le désordre.
function scriptsIntegres(scripts, debuts, signaler) {
  const separateur = '\n;\n', code = scripts.join(separateur);
  if (!signaler) return extraireJs(code);
  const noms = [];
  const e = extraireJs(code, (nom, pos, genre) => noms.push({ nom, pos, genre }));
  let bloc = 0, debut = 0;
  for (const { nom, pos, genre } of noms.sort((a, b) => a.pos - b.pos)) {
    while (pos >= debut + scripts[bloc].length) debut += scripts[bloc++].length + separateur.length;
    signaler(nom, debuts[bloc] + pos - debut, genre);
  }
  return e;
}

// Composant à fichier unique (.vue, .svelte) : le script est lu comme du JS, le gabarit compte
// ses liaisons d'événement et ses directives.
function extraireComposant(texte, langue, signaler) {
  const scripts = [];
  // En une passe : un <script> commenté est sauté, un « <!-- » écrit dans un script ne commente rien.
  const debuts = signaler && [];
  const reste = retirerBlocs(texte, ['!--', 'script'], scripts, null, debuts);
  const e = scripts.length ? scriptsIntegres(scripts, debuts, signaler) : { lang: 'js' };
  const styles = [];
  const gabarit = retirerBlocs(reste, ['style'], styles);
  const sources = sourcesDeComposant(texte);
  const feuilles = [...new Set([...styles.flatMap((s) => importsDeStyle(s, masquerCss(s))), ...sources.style])];
  if (feuilles.length) e.feuilles = feuilles;
  const imports = [...sources.script, ...sources.template];
  if (imports.length) e.imports = [...new Set([...(e.imports || []), ...imports])];
  if (e.differes) e.differes = e.differes.filter((s) => !imports.includes(s));
  e.lang = langue; e.lignes = compterLignes(texte); e.composant = 1;
  e.evenements = (e.evenements || 0) + (langue === 'vue'
    ? compter(/@[a-z][\w:.-]*\s*=|\bv-on:[\w-]+\s*=|\bon[a-z]+\s*=\s*["']/gi, gabarit)
    : compterEvenementsSvelte(gabarit));
  e.branchements = (e.branchements || 0) + compter(/\bv-(?:if|for|else-if|show)\b|\{#(?:if|each|await)\b/g, gabarit);
  return e;
}

// Les classes mères, juste après le nom ; bornées pour rester linéaire.
const BASES_PY = /[ \t]*\(([^()]{0,400})/y;

// Celles de `positions` (croissantes, en début de ligne) écrites dans une fonction ou sous « if TYPE_CHECKING: » :
// ces imports-là ne sont pas exécutés au chargement du module.
function differesPython(m, positions) {
  const trouvees = new Set(), pile = [], largeur = (blancs) => blancs.replace(/\t/g, '  ').length;
  const fermer = (indentation) => { while (pile.length && pile[pile.length - 1].indentation >= indentation) pile.pop(); };
  const blocs = m.matchAll(/^([ \t]*)(?:(?:async\s+)?(def)|(if)\s+(?:\w+\.)?TYPE_CHECKING\s*:|(?:class|if|elif|else|try|except|finally|with|for|while|match)\b)/gm);
  let bloc = blocs.next().value;
  for (const p of positions) {
    for (; bloc && bloc.index < p; bloc = blocs.next().value) {
      const indentation = largeur(bloc[1]);
      fermer(indentation);
      pile.push({ indentation, differe: !!(bloc[2] || bloc[3]) || !!pile[pile.length - 1]?.differe });
    }
    fermer(largeur(/[ \t]*/y.exec(m.slice(p, p + 200))[0]));
    if (pile[pile.length - 1]?.differe) trouvees.add(p);
  }
  return trouvees;
}

function extrairePython(texte, chemin, signaler) {
  const a = masquerPython(texte, true), b = masquerPython(texte, false);
  const m = a.m, code = b.m;
  const e = { lang: 'py', lignes: compterLignes(texte) };
  vuesPython(e, m, code);
  // « paquet » pour import, « depuis:noms » pour from (les points d'un import relatif sont conservés).
  const imports = new Set(), releves = [], noms = new Map();
  const relever = (spec, position) => { imports.add(spec); releves.push([position, spec]); };
  // Cherchés dans m (littéraux masqués) : un « >>> from x import y » de docstring n'est pas un import.
  // « import a, b as c » relève a et b ; « _ » fait partie des noms (async_checks, module_loading).
  for (const r of m.matchAll(/^[ \t]*import\s+([\p{L}\p{N}_.]+(?:\s+as\s+[\p{L}\p{N}_]+)?(?:[ \t]*,[ \t]*[\p{L}\p{N}_.]+(?:\s+as\s+[\p{L}\p{N}_]+)?)*)/gmu)) for (const n of r[1].split(',')) {
    const [spec, alias] = n.trim().split(/\s+as\s+/);
    relever(spec, r.index);
    lierNom(noms, alias || spec, spec);
  }
  for (const r of m.matchAll(/^[ \t]*from\s+([\p{L}\p{N}_.]*)\s+import\s+(\([^()]*\)|[^\n(#]+)/gmu)) {
    const membres = r[2].replace(/[()]/g, '').split(',').map((n) => {
      const [membre, alias] = n.trim().split(/\s+as\s+/);
      if (membre) lierNom(noms, alias || membre, r[1] + ':' + membre, membre);
      return membre;
    });
    relever(r[1] + ':' + membres.join(','), r.index);
  }
  const tardifs = differesPython(m, releves.map(([position]) => position).sort((x, y) => x - y));
  const statiques = new Set(releves.filter(([position]) => !tardifs.has(position)).map(([, spec]) => spec));
  let classes = 0, methodes = 0, fonctions = 0, cas = 0;
  // Les « def » sont empilés aussi : une fonction écrite dans un test n'est pas un test de plus.
  const pile = [];
  let principal = -1;   // indentation d'un « if __name__ == '__main__' » ouvert : pytest n'y ramasse aucun test
  for (const r of m.matchAll(/^([ \t]*)(?:(?:async\s+)?(class|def)\s+([\p{L}_][\w\u0080-\uFFFF]*)|(if\s+__name__)\b|(?:if|elif|else|try|except|finally|with|for|while|match)\b)/gmu)) {
    const indentation = r[1].replace(/\t/g, '  ').length;
    while (pile.length && pile[pile.length - 1].indentation >= indentation) pile.pop();
    if (indentation <= principal) principal = -1;
    if (r[4]) principal = indentation;
    if (!r[2]) continue;   // un « if » ou un « try » ferme les blocs plus profonds : la fonction qu'il contient n'est pas dans la précédente
    const parent = pile[pile.length - 1], dansClasse = !!parent && parent.dansClasse;
    if (r[2] === 'class') {
      classes++;
      signaler?.(r[3], r.index, 'type');
      // Classe de tests (pytest, unittest, Django) : son nom ou une classe mère le dit.
      BASES_PY.lastIndex = r.index + r[0].length;
      const bases = BASES_PY.exec(m);
      pile.push({ indentation, classe: true, dansClasse: true, tests: /^Test|Test(?:s|Case)?$/.test(r[3]) || (!!bases && /Test(?:s|Case)?\b/.test(bases[1])) });
    } else {
      // Une fonction écrite dans une autre (décorateur, fermeture) ne compte pas, comme en JS.
      if (!parent || parent.classe) {
        signaler?.(r[3], r.index, dansClasse ? 'methode' : 'fonction');
        if (dansClasse) methodes++; else fonctions++;
      }
      // Hors classe de tests, une méthode « test_connection » reste du code applicatif.
      if (r[3].startsWith('test_') && principal < 0 && (!parent || parent.tests)) cas++;
      pile.push({ indentation, dansClasse, tests: false });
    }
  }
  const locaux = routeursPython(code, m, noms, e), groupes = new Map(), chemins = new Set(), autres = new Set();
  // L'appel lui-même doit être hors littéral (m garde les positions) : « rf.get('/x/') » d'une docstring n'est pas une route.
  for (const r of code.matchAll(/\b(?:(\w+)\.)?(route|get|post|put|patch|delete|add_url_rule)\s*\(\s*(['"])(\/[^'"]*)\3/g)) {
    if (m[r.index] !== code[r.index]) continue;
    const nom = r[1], local = locaux.get(nom);
    if (!local && /^(?:requests|httpx|aiohttp|client|api|session)$/.test(nom)) continue;
    if (local) {
      if (!groupes.has(nom)) groupes.set(nom, { nom, ...local, chemins: [] });
      groupes.get(nom).chemins.push(r[4]);
    } else autres.add(r[4]);
    chemins.add(joindreRoute(local?.prefixe, r[4]));
  }
  // Django : les chemins de urlpatterns ne commencent pas par une barre oblique.
  if (/\burlpatterns\b/.test(code)) for (const r of code.matchAll(/\bpath\s*\(\s*r?(['"])([^'"]*)\1/g)) if (r[2]) autres.add('/' + r[2].replace(/^\/+|\/+$/g, ''));
  for (const chemin of autres) chemins.add(chemin);
  if (groupes.size) {
    e.routeurs = [...groupes.values()];
    if (autres.size) e.horsRouteurs = [...autres];
  }
  e.classes = classes; e.methodes = methodes; e.fonctions = fonctions;
  if (imports.size) e.imports = [...imports];
  if (imports.size > statiques.size) e.differes = [...imports].filter((spec) => !statiques.has(spec));
  if (chemins.size) { e.routes = chemins.size; e.chemins = [...chemins]; }
  const designes = releverDesignesPython(code, m, a.positions, chemin);
  if (designes.size) e.designes = [...designes];
  e.tests = cas || compter(/^class\s+Test\w*/gm, m);
  e.branchements = compter(BRANCHEMENTS_PY, m);
  e.externes = compter(/\brequests\.(?:get|post|put|delete|request|head)\b|\burllib\.request\.urlopen\b|\bhttpx\.|\bhttp\.client\.|\baiohttp\.|\bsmtplib\.|\bsocket\.socket\b|\bboto3\./g, code);
  Object.assign(e, sqlDesChaines(a.chaines));
  django(e, m, code, chemin);
  return e;
}

function extraireHtml(texte, signaler, chemin) {
  const debuts = signaler && [];
  const e = { lang: 'html', lignes: compterLignes(texte) };
  if (/\.(twig|ejs)$/i.test(chemin)) texte = pageGabarit(e, texte, /\.ejs$/i.test(chemin), masquerJs);
  else if (texte.includes('{%')) vuesHtml(e, sansCommentaires(texte, false));
  const { enLigne, actions, ...page } = releverHtml(texte, debuts);
  Object.assign(e, page);
  const s = e.scripts, t = e.styles, l = e.liens;
  delete e.scripts; delete e.styles; delete e.liens;
  if (s.length) e.scripts = s;
  if (t.length) e.styles = t;
  if (l.length) e.liens = l;
  if (enLigne.join('').trim()) {
    const x = scriptsIntegres(enLigne, debuts, signaler);
    for (const k of ['fonctions', 'dom', 'fetch', 'evenements', 'branchements', 'sql', 'tests']) if (x[k]) e[k] = (e[k] || 0) + x[k];
    for (const k of ['imports', 'differes', 'urls', 'tables', 'fks', 'citations']) if (x[k] && x[k].length) e[k] = x[k];
    for (const u of x.demandes || []) actions.add(u);
    if (x.noms) e.noms = x.noms;
    if (x.chemins) { e.routes = x.routes; e.chemins = x.chemins; }
  }
  if (actions.size) e.demandes = [...actions];
  return e;
}

function extraireCss(texte) {
  const m = masquerCss(texte);
  let regles = 0, prof = 0, profondeur = 0;
  for (let i = 0; i < m.length; i++) { if (m[i] === '{') { regles++; if (++prof > profondeur) profondeur = prof; } else if (m[i] === '}') prof--; }
  const e = { lang: 'css', lignes: compterLignes(texte), regles, profondeur }, imports = importsDeStyle(texte, m);
  if (imports.length) e.imports = imports;
  return e;
}

// Relève ce que la ville montre d'un texte de code. Rend null si le texte n'est pas lisible
// (binaire). Les champs absents valent zéro.
export function extraire(langue, texte, chemin = '', signaler) {
  const t = texte.charCodeAt(0) === 0xfeff ? texte.slice(1) : texte;
  if (!t.trim() || t.slice(0, 8000).includes('\u0000')) return null;
  switch (langue) {
    case 'php': return extrairePhp(t, signaler, chemin);
    case 'js': case 'ts': return extraireJs(t, signaler, chemin);
    case 'vue': case 'svelte': return extraireComposant(t, langue, signaler);
    case 'py': return extrairePython(t, chemin, signaler);
    case 'prisma': return { lang: 'prisma', lignes: compterLignes(t), ...prisma(masquerJs(t, true).m, t) };
    case 'html': return extraireHtml(t, signaler, chemin);
    case 'css': return extraireCss(t);
    case 'sql': return { lang: 'sql', lignes: compterLignes(t), ...releverSql(masquerSql(t)) };
  }
  return LANGAGES.get(langue)?.extraire(t, chemin, signaler) ?? null;
}

// Seulement à l'ouverture d'une fiche : aucun nom supplémentaire dans le cache ou le modèle.
// Les positions sont celles du texte sans BOM. Une seule passe pour numéroter les lignes.
export function declarations(chemin, texte) {
  const { langue } = identifierLangue(chemin);
  const noms = [];
  extraire(langue, texte, chemin, (nom, pos, genre) => noms.push({ nom, pos, genre }));
  let i = 0, ligne = 1;
  const t = texte.replace(/^\uFEFF/, '');
  return noms.sort((a, b) => a.pos - b.pos).map(({ nom, pos, genre }) => {
    while (i < pos) if (t[i++] === '\n') ligne++;
    return { nom, ligne, genre };
  });
}
