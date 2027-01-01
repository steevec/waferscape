#!/usr/bin/env node
// Waferscape — serveur local de la visionneuse.
//   waferscape mon-projet/      analyse ce projet et construit sa ville
//   waferscape --demo           ville de démonstration (données synthétiques), aussi sans aucun argument
//   waferscape --port 4173      port d'écoute (défaut 4173)
//   waferscape --no-open        ne pas ouvrir le navigateur
//   waferscape --no-cache       analyse sans le cache du projet (.waferscape-cache), ni lu ni écrit
//   waferscape mon-projet/ --export ville/   écrit la ville dans un dossier autonome (bin/exporter.js), sans rien servir
//   waferscape --arret-seul     s'arrête quand plus aucune page n'est ouverte (lanceur scripts/demo-windows.vbs)
//   waferscape --help, --version   aide, version du paquet ; une option inconnue s'arrête en code 2
// Un projet analysé se règle par un .waferscape.json à sa racine (docs/analyseur.md).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { generateDemo } from '../demo/generate-demo.js';
import { createVeille, ecouter } from './ecoute.js';
import { ErreurExport, exporter, verifierSortie } from './exporter.js';
import { variants } from '../viewer/variants.js';
import { modelPath, piecesDe } from './modeles.js';
import { analyser, empreinte, ErreurDossier } from '../analyzer/analyze.js';
import { langue, langueDe, texte } from '../viewer/langue.js';
import { FORMAT, analysePour } from '../analyzer/model.js';
import { declarations, OCTETS_MAX } from '../analyzer/scan.js';
import { ErreurConfig, nombre } from '../analyzer/config.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// three se résout là où npm l'a posé (à côté de nous, ou remonté par npx) : on part de son point d'entrée.
const threeRoot = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three')));

const args = process.argv.slice(2);
const opt = (name) => args.includes(name);
// Options connues : toute autre option s'explique en une ligne (code 2) au lieu de lancer la démo en silence.
const AVEC_VALEUR = ['--port', '--seed', '--export'];
const OPTIONS = [...AVEC_VALEUR, '--demo', '--no-open', '--no-cache', '--arret-seul', '--help', '-h', '--version', '-v'];
const inconnue = args.find((a, i) => a.startsWith('-') && !OPTIONS.includes(a) && !AVEC_VALEUR.includes(args[i - 1]));
if (inconnue) {
  console.error(texte(`Unknown option: ${inconnue} (see waferscape --help).`, `Option inconnue : ${inconnue} (waferscape --help pour la liste).`));
  process.exit(2);
}
// Number peut arrondir une fraction à un entier, voire à zéro. Comparer les chiffres
// saisis à ceux de l'entier réellement obtenu, même au-delà de 2^53.
function graineExacte(valeur, n) {
  if (!Number.isInteger(n)) return false;
  if (/^0[box]/i.test(valeur)) return BigInt(valeur) === BigInt(n);

  const [mantisse, exposant = '0'] = valeur.replace(/^[+-]/, '').split(/e/i);
  const [unites, fraction = ''] = mantisse.split('.');
  const chiffres = (unites + fraction).replace(/^0+/, '');
  if (n === 0) return chiffres === '';

  const entier = BigInt(Math.abs(n)).toString();
  // La virgule déplacée par l’exposant doit tomber juste après les unités.
  if (chiffres.length - fraction.length + Number(exposant) !== entier.length) return false;
  const longueur = Math.max(chiffres.length, entier.length);
  return chiffres.padEnd(longueur, '0') === entier.padEnd(longueur, '0');
}

// Vérifier chaque occurrence avant toute écoute. Comme auparavant, la première valeur fait foi.
const nombres = {};
let sortie = null; // dossier de --export
for (const [i, option] of args.entries()) {
  if (!AVEC_VALEUR.includes(option)) continue;
  const valeur = args[i + 1]?.trim();
  if (!valeur || OPTIONS.includes(valeur) || valeur.startsWith('--')) {
    console.error(texte(`Missing value for ${option}.`, `Valeur manquante pour ${option}.`));
    process.exit(2);
  }
  if (option === '--export') { sortie ??= path.resolve(args[i + 1]); continue; }
  const n = Number(valeur);
  if (option === '--port' && (!/^\d{1,5}$/.test(valeur) || n > 65535)) {
    console.error(texte(`Invalid port: “${valeur}” (expected an integer from 0 to 65535).`, `Port invalide : « ${valeur} » (entier de 0 à 65535 attendu).`));
    process.exit(2);
  }
  if (option === '--seed' && !graineExacte(valeur, n)) {
    console.error(texte(`Invalid seed: “${valeur}” (expected an exactly representable integer).`, `Graine invalide : « ${valeur} » (entier représentable sans arrondi attendu).`));
    process.exit(2);
  }
  nombres[option] ??= n;
}
const port = nombres['--port'] ?? 4173;
const seed = nombres['--seed'] ?? 7;
// Aide et version : affichées, rien n'est lancé. En anglais, comme le README (tableau des options).
if (opt('--help') || opt('-h')) {
  console.log(texte(`Usage: waferscape [folder] [options]

  <folder>        Analyses this project instead of serving the demo.
  --demo          Serves the demo city, also the default when no folder is given.
  --port <n>      Listening port, 4173 by default.
  --seed <n>      Seed of the synthetic city (integer, 7 by default).
  --export <dir>  Writes the city to this new or empty folder, ready for any static web host, then exits.
                  It holds file names and paths, never their code.
  --no-open       Does not open the browser.
  --no-cache      Analyses without the project's .waferscape-cache/: neither read nor written.
  --arret-seul    Stops by itself about 90 s after the last open tab closes (Windows launcher).
  -h, --help      Shows this help.
  -v, --version   Shows the version.

A project is configured by a .waferscape.json at its root (docs/analyseur.md).`, `Usage : waferscape [dossier] [options]

  <dossier>       Analyse ce projet au lieu de servir la démo.
  --demo          Sert la ville de démonstration, aussi par défaut sans dossier.
  --port <n>      Port d’écoute, 4173 par défaut.
  --seed <n>      Graine de la ville synthétique (entier, 7 par défaut).
  --export <d>    Écrit la ville dans ce dossier, nouveau ou vide, prêt pour un hébergement statique, puis s’arrête.
                  Il contient les noms et chemins des fichiers, jamais leur code.
  --no-open       N’ouvre pas le navigateur.
  --no-cache      Ne lit ni n’écrit le cache .waferscape-cache/ du projet.
  --arret-seul    S’arrête environ 90 s après la fermeture du dernier onglet (lanceur Windows).
  -h, --help      Affiche cette aide.
  -v, --version   Affiche la version.

Configure ton projet avec un fichier .waferscape.json à sa racine (docs/analyseur.md).`));
  process.exit(0);
}
if (opt('--version') || opt('-v')) {
  console.log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  process.exit(0);
}
// Dossier du projet à analyser : premier argument qui n'est ni une option ni la valeur d'une option.
// --demo le ignore ; sans dossier ni --demo, c'est la démonstration.
const dossiers = args.filter((a, i) => !a.startsWith('-') && !AVEC_VALEUR.includes(args[i - 1]));
if (dossiers.length > 1) {
  console.error(texte(`Expected one folder, got an extra argument: “${dossiers[1]}”.`, `Un seul dossier attendu : « ${dossiers[1]} » est en trop.`));
  process.exit(2);
}
// Arrêt seul : option du lanceur Windows, qui n'a pas de fenêtre pour arrêter le serveur.
const veille = opt('--arret-seul') ? createVeille(90000) : null;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream' };

let model = null;
// Projet analysé : son dossier, puis la clé qui l'identifie auprès des autres Waferscape (après la première
// analyse). Null pour la démonstration.
let projet = dossiers.length && !opt('--demo') ? { dossier: path.resolve(dossiers[0]) } : null;
function getModel() {
  if (!projet) return model ??= generateDemo({ seed });
  // Recalculé à chaque chargement de page : le cache de l'analyseur fait qu'on ne relit que ce qui a changé.
  const m = analyser(projet.dossier, { cache: !opt('--no-cache') });
  projet.cle = m.project.key;
  return m;
}
// Modèle construit au lancement, gardé pour la première page seulement : elle ne fait pas rejouer l'analyse, et
// chaque chargement suivant la relance (getModel).
let modeleDuLancement = null;
let fichiersDuModele = new Set();

// Le fichier peut avoir changé depuis l'analyse, notamment être devenu un lien.
// Résoudre aussi la racine pour accepter un projet ouvert par une jonction.
function nomsDuFichier(chemin) {
  try {
    const fichier = path.join(fs.realpathSync(projet.dossier), chemin);
    if (fs.realpathSync(fichier) !== fichier) return [];
    const etat = fs.statSync(fichier);
    if (!etat.isFile() || etat.size > OCTETS_MAX) return [];
    return declarations(chemin, fs.readFileSync(fichier, 'utf8'));
  } catch { return []; }
}
// Bilan de l'analyse, affiché au lancement : ce qui est dessiné, puis chaque limite atteinte. Le modèle les
// porte aussi (`analysis.empty`, `analysis.limits`) et la visionneuse les montre à l'écran.
function bilanDe(m) {
  const a = m.analysis;
  // En français, zéro prend le singulier (« 0 table ») : le pluriel ne vient qu'à partir de deux.
  const compte = (n, mot) => `${nombre(n)} ${mot}${(langue === 'fr' ? n > 1 : n !== 1) ? 's' : ''}`;
  const duree = a.ms < 1000 ? `${a.ms} ms` : `${(a.ms / 1000).toLocaleString(langue, { maximumFractionDigits: 1 })} s`;
  return [
    texte(`Project “${m.project.name}”: ${compte(a.files, 'file')}, ${compte(a.tables, 'table')}, ${compte(a.links, 'link')} (${duree}).`,
      `Projet « ${m.project.name} » : ${compte(a.files, 'fichier')}, ${compte(a.tables, 'table')}, ${compte(a.links, 'lien')} (${duree}).`),
    ...(a.empty ? [a.empty] : []),
    ...(a.limits || []),
  ];
}

// Sert un fichier sous `base` sans jamais en sortir (chemin normalisé puis comparé à la base).
function serveFrom(base, rel, res, cible) {
  const target = path.normalize(path.join(base, rel));
  if (!target.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(target, (err, buf) => {
    if (err) return refuser(res, 404, texte('Not found', 'Introuvable', cible));
    res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

// Réponse courte en clair, pour les refus et les erreurs.
function refuser(res, code, texte) {
  if (res.headersSent) return res.end();
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(texte);
}

// Une requête mal formée reçoit une réponse 4xx et le serveur continue : ni l'analyse de l'adresse,
// ni l'aiguillage ne doivent l'arrêter. Le journal ne reprend pas l'adresse demandée (caractères
// de contrôle) mais la raison du refus.
// Seule la boucle locale est servie : une page tierce qui fait pointer son propre domaine sur
// 127.0.0.1 (rebinding DNS) envoie l'en-tête Host de ce domaine et ne lit pas la carte du projet.
// Un Host sans port reste admis (aucun navigateur ne l'omet sur un port non standard).
const HOTES_LOCAUX = new Set(['127.0.0.1', 'localhost', '[::1]']);
function hoteLocal(host) {
  const m = /^(\[[^\]]*\]|[^:]+)(?::(\d+))?$/.exec(String(host || '').toLowerCase());
  return !!m && HOTES_LOCAUX.has(m[1]) && (m[2] === undefined || Number(m[2]) === server.address()?.port);
}

const server = http.createServer((req, res) => {
  const preference = req.headers['accept-language']?.split(/[,;]/)[0];
  const cible = preference && preference !== '*' ? langueDe(preference) : langue;
  const reponse = (en, fr) => texte(en, fr, cible);
  if (!hoteLocal(req.headers.host)) { console.error(texte('Request rejected (403): non-loopback host', 'Requête refusée (403) : hôte étranger à la boucle locale')); return refuser(res, 403, reponse('Host rejected', 'hôte refusé')); }
  let url, p;
  try { url = new URL(req.url, 'http://localhost'); p = decodeURIComponent(url.pathname); }
  catch (err) { console.error(texte(`Request rejected (400): ${err.message}`, `Requête refusée (400) : ${err.message}`)); return refuser(res, 400, reponse('Invalid request', 'requête invalide')); }
  // Un octet nul dans le chemin fait jeter fs.readFile au lieu de répondre « introuvable ».
  if (p.includes('\0')) { console.error(texte('Request rejected (400): null byte in path', 'Requête refusée (400) : octet nul dans le chemin')); return refuser(res, 400, reponse('Invalid request', 'requête invalide')); }
  try {
  if (p === '/' || p === '/index.html') return serveFrom(path.join(root, 'viewer'), 'index.html', res, cible);
  if (p === '/api/model') {
    // Un autre lancement qui demande seulement qui tient le port (bin/ecoute.js) : réponse immédiate, sans
    // analyse (elle dépasserait son délai sur un gros projet) et sans prendre le modèle gardé pour la page.
    if (req.headers['x-waferscape-sonde']) {
      res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-cache' });
      return res.end(JSON.stringify({ format: FORMAT, project: projet ? { key: projet.cle } : { seed } }));
    }
    let m;
    // Le projet a bougé depuis le lancement (dossier déplacé, .waferscape.json devenu invalide).
    try { m = modeleDuLancement ?? getModel(); modeleDuLancement = null; }
    catch (err) {
      console.error(texte('Analysis failed (500):', 'Analyse impossible (500) :'), err.message);
      return refuser(res, 500, reponse('Analysis failed: ', 'analyse impossible : ') + (err.messages?.[cible] ?? err.message));
    }
    if (projet) fichiersDuModele = new Set(m.elements.filter((e) => e.path && e.kind !== 'table').map((e) => e.path));
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-cache', 'Vary': 'Accept-Language' });
    // `racine` : dossier du projet, pour ouvrir un fichier dans l'éditeur (viewer/fiche.js, fichierDe). Ajoutée ici et
    // non par l'analyseur, qu'un autre hôte peut réutiliser : ce serveur-ci ne répond qu'à la boucle locale.
    return res.end(JSON.stringify({ ...m, analysis: analysePour(m.analysis, cible), models: piecesDe(m), ...(projet ? { racine: projet.dossier } : {}), ...(veille ? { arretSeul: true } : {}) }));
  }
  if (p === '/api/declarations') {
    const chemin = url.searchParams.get('fichier');
    if (!fichiersDuModele.has(chemin)) return refuser(res, 404, reponse('Not found', 'Introuvable'));
    const noms = nomsDuFichier(chemin);
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(noms));
  }
  // La page y revient pour savoir si sa ville est périmée (viewer/changement.js). Projet devenu illisible : pas
  // d'empreinte plutôt qu'une erreur, que le navigateur écrirait en console ; recharger la page dira la cause.
  if (p === '/api/empreinte' && projet) {
    let fingerprint = null;
    try { fingerprint = empreinte(projet.dossier); }
    catch (err) { if (!(err instanceof ErreurDossier || err instanceof ErreurConfig)) throw err; }
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ fingerprint }));
  }
  if (p === '/api/flux' && veille) return veille.tenir(res);
  const variant = p.match(/^\/viewer\/models\/([a-z_]+)\.glb$/)?.[1];
  if (variants.includes(variant)) return serveFrom(root, path.relative(root, modelPath(variant)), res, cible);
  if (p.startsWith('/viewer/')) return serveFrom(path.join(root, 'viewer'), p.slice(8), res, cible);
  if (p.startsWith('/three/')) return serveFrom(threeRoot, p.slice(7), res, cible);
  refuser(res, 404, reponse('Not found', 'Introuvable'));
  } catch (err) { console.error(texte('Request failed (500):', 'Requête non servie (500) :'), err); refuser(res, 500, reponse('Internal server error', 'erreur interne du serveur')); }
});

function ouvrir(url) {
  if (opt('--no-open')) return;
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
}
// Le projet est analysé avant d'écouter : un dossier ou un .waferscape.json fautif s'arrête ici, en une
// ligne (code de sortie 2 : erreur d'utilisation).
let bilan = [];
function refuserExport(err) {
  if (!(err instanceof ErreurExport)) throw err;
  console.error(err.message);
  process.exit(err.code);
}
// Avant l'analyse : un dossier d'export refusé se dit tout de suite.
if (sortie) { try { verifierSortie(sortie); } catch (err) { refuserExport(err); } }
if (projet) {
  try { modeleDuLancement = getModel(); bilan = bilanDe(modeleDuLancement); }
  catch (err) {
    if (!(err instanceof ErreurDossier || err instanceof ErreurConfig)) throw err;
    console.error(err.message);
    process.exit(2);
  }
}
// Export : des fichiers, puis c'est fini. Ni serveur, ni navigateur.
if (sortie) {
  let bilanExport;
  try { bilanExport = exporter(modeleDuLancement ?? getModel(), sortie, threeRoot); } catch (err) { refuserExport(err); }
  const mo = (bilanExport.octets / 1e6).toLocaleString(langue, { maximumFractionDigits: 1 });
  bilan.forEach((ligne) => console.log(ligne));
  console.log(texte(`City exported to ${sortie} (${bilanExport.fichiers} files, ${mo} MB).`, `Ville exportée dans ${sortie} (${bilanExport.fichiers} fichiers, ${mo} Mo).`));
  if (projet) console.log(texte('Before sharing: it shows the names and paths of your files, modules, tables and routes, never their code.', 'Avant de partager : on y lit les noms et chemins de tes fichiers, modules, tables et routes, jamais leur code.'));
  console.log(texte('Put it on any static web host. Opening index.html by double-click does not work: browsers block it.', 'Dépose-le sur un hébergement web statique. Ouvrir index.html par double-clic ne marche pas : les navigateurs le bloquent.'));
  const dedans = projet && path.relative(projet.dossier, sortie);
  if (projet && !path.isAbsolute(dedans) && dedans.split(path.sep)[0] !== '..') console.log(texte('This folder is inside the project: add it to "exclude" in .waferscape.json, or the next analysis will draw it too.', 'Ce dossier est dans le projet : ajoute-le à « exclude » dans .waferscape.json, sinon la prochaine analyse le dessinera aussi.'));
  process.exit(0);
}
// Un port occupé ne plante pas : le même projet déjà servi → on rouvre sa page ; un autre Waferscape ou
// autre chose → message (bin/ecoute.js).
const url = await ecouter(server, { port, ouvrir, attendu: projet ? { cle: projet.cle } : { seed } });
veille?.demarrer();
console.log(`Waferscape${texte(':', ' :')} ${url}${opt('--demo') ? texte(' (demo)', ' (démo)') : ''}`);
bilan.forEach((ligne) => console.log(ligne));
ouvrir(url);
