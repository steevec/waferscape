// Waferscape — Dart et Flutter.
//
// Un import cite un fichier : son chemin depuis le fichier qui l'écrit, ou « package:nom/chemin », qui
// désigne le dossier lib/ du paquet de ce nom. Les noms de paquets viennent des pubspec.yaml du projet ;
// un paquet qu'aucun d'eux ne nomme est externe. Un import conditionnel relie toutes ses variantes.
//
// Non suivis : « part of nom; » (la bibliothèque, elle, nomme ses morceaux), routes de navigation, adresses
// demandées par un client HTTP, tables déclarées en Dart (Drift, Floor), code écrit par un générateur.

import fs from 'node:fs';
import path from 'node:path';
import { Masque, apparier, compter, compterLignes, dansPlages, entetes, profondeurs, sqlDesChaines } from '../texte.js';

const mots = (liste) => new Set(liste.split(' '));

// ---- Masquage ---------------------------------------------------------------------

const SPECIAUX = /["'/]/g, SPECIAUX_TROU = /["'/{}]/g, LITTERAL = /["'\\$\n]/g, COMMENTAIRE = /\/\*|\*\//g;
const VARIABLE = /\$[A-Za-z_]\w*/y;

// Masque commentaires (« /* » s'imbrique) et chaînes : simples, triples, brutes (r'…'). Le code d'une
// interpolation « ${…} » reste lisible, accolades comprises. Les chaînes ouvertes sont empilées, sans récursion.
// Rend aussi les chaînes : { debut, valeur }, celles qui se suivent (« 'a' 'b' ») n'en faisant qu'une.
function masquer(t) {
  const M = new Masque(t), chaines = [], pile = [];
  let i = 0, litteral = false;   // litteral : on lit le texte de la chaîne en haut de pile, pas du code
  let precedente = null, finPrecedente = -1;
  while (i < t.length) {
    const c = pile[pile.length - 1];
    if (litteral) {
      let k = i, de = i, trou = false, fin = -1;
      while (fin < 0) {
        LITTERAL.lastIndex = k;
        k = LITTERAL.exec(t)?.index ?? t.length;
        const s = t[k];
        if (k === t.length) fin = k;
        else if (s === '\n') { if (c.triple) k++; else fin = k; }   // une chaîne simple non fermée s'arrête en fin de ligne
        else if (s === '\\') {
          if (c.brute) { k++; continue; }
          // Un retour à la ligne ou une tabulation écrits « \n », « \t » séparent deux mots.
          if (/[nrt]/.test(t[k + 1])) { c.valeur.push(t.slice(de, k), ' '); de = k + 2; }
          k = Math.min(t.length, k + (t[k + 1] === '\n' && !c.triple ? 1 : 2));
        } else if (s === '$') {
          if (c.brute) { k++; continue; }
          if (t[k + 1] === '{') { trou = true; fin = k + 2; continue; }
          VARIABLE.lastIndex = k;
          const v = VARIABLE.exec(t);
          if (v) { c.valeur.push(t.slice(de, k), '\u0000'); de = k + v[0].length; }
          k += v ? v[0].length : 1;
        } else if (s === c.signe && (!c.triple || (t[k + 1] === s && t[k + 2] === s))) fin = k + (c.triple ? 3 : 1);
        else k++;
      }
      if (k > de) c.valeur.push(t.slice(de, k));
      M.blanc(i, trou ? fin - 1 : fin);
      i = fin; litteral = false;
      if (trou) { c.valeur.push('\u0000'); c.prof = 0; } else { pile.pop(); precedente = c; finPrecedente = fin; }
      continue;
    }
    const cherche = c ? SPECIAUX_TROU : SPECIAUX;
    cherche.lastIndex = i;
    const ici = cherche.exec(t)?.index ?? t.length;
    if (precedente && /\S/.test(t.slice(i, ici).replace(/r$/, ''))) precedente = null;
    i = ici;
    if (i === t.length) break;
    const s = t[i];
    if (s === '{') { c.prof++; i++; precedente = null; continue; }
    if (s === '}') { precedente = null; i++; if (c.prof-- <= 0) litteral = true; continue; }
    if (s === '/') {
      const deux = t[i + 1];
      if (deux !== '/' && deux !== '*') { i++; precedente = null; continue; }
      let fin = t.length;
      if (deux === '/') { const f = t.indexOf('\n', i); if (f >= 0) fin = f; } else {
        COMMENTAIRE.lastIndex = i;
        for (let prof = 0, r; (r = COMMENTAIRE.exec(t));) if (!(prof += r[0] === '/*' ? 1 : -1)) { fin = COMMENTAIRE.lastIndex; break; }
      }
      M.blanc(i, fin); i = fin; continue;
    }
    const brute = t[i - 1] === 'r' && i - 1 >= finPrecedente && !/[\w$]/.test(t[i - 2] ?? ''), triple = t[i + 1] === s && t[i + 2] === s;
    const debut = brute ? i - 1 : i, fin = i + (triple ? 3 : 1);
    M.blanc(debut, fin); i = fin; litteral = true;
    let valeur = precedente?.valeur;
    if (!valeur) { valeur = []; chaines.push({ debut, valeur }); }
    precedente = null;
    pile.push({ signe: s, triple, brute, prof: 0, valeur });
  }
  return { m: M.texte(), chaines: chaines.map((c) => ({ debut: c.debut, valeur: c.valeur.join('') })) };
}

// ---- Relevé -----------------------------------------------------------------------

const NOM = '[A-Za-z_$][\\w$]*';
const TYPE = new RegExp(`(?<![\\w$.])(?:(?:mixin\\s+)?class|enum|mixin|extension(?:\\s+type(?:\\s+const)?)?)\\s+((?!class\\b|on\\b|type\\b)${NOM})(?=\\s*[<{(=]|\\s+(?:extends|with|implements|on)\\b)|(?<![\\w$.])extension\\s+on\\b`, 'g');
const APPEL = new RegExp(`(?<![\\w$])(${NOM})\\s*(?:<[^<>(){};]{0,200}>\\s*)?\\(`, 'g');
const PAS_UNE_FONCTION = mots('if for while switch catch assert return await yield throw super this Function in is as case when on else do new const');
const CORPS = /\s*(?:(?:async|sync)\b\s*\*?\s*)?(?:\{|=>)/y;
const DIRECTIVE = /(import|export|part|library)\b([^;{}]*);/y;
const ANNOTATION = /@[\w$]+(?:\s*\.\s*[\w$]+)*/y;

const BRANCHEMENTS = /\b(?:if|for|while|case|catch|when)\b|&&|\|\||\?\?|\s\?(?=\s)/g;
const EVENEMENTS = /(?<![\w$])on[A-Z]\w*\s*:/g;
const RESEAU = /(?<![\w$.])(?:HttpClient|Dio|IOClient|BrowserClient|RetryClient)\s*\(|(?<![\w$])(?:WebSocket|WebSocketChannel|IOWebSocketChannel|Socket|SecureSocket)\s*\.\s*connect\s*\(/g;
const TESTS = /(?<![\w$.])(?:test|testWidgets|testGoldens|blocTest|patrolTest|testWithGame|testWithFlameGame)\s*(?:<[^<>(){};]{0,200}>\s*)?\(/g;
const PAQUET_TESTS = /^package:(?:test|flutter_test|integration_test|bloc_test|flame_test|patrol)\//;
const ROUTES = /(?<![\w$])(?:(\w+)\s*\.|\.)\.?\s*(?:get|post|put|delete|patch|head|all)\s*\(\s*/g;
const ROUTES_ANNOTEES = /@Route\s*(?:\.\s*\w+\s*)?\(/g;

// Les directives, toujours en tête du fichier : rien n'est cherché au-delà de la première déclaration.
function directives(m, chaines) {
  const imports = [], morceaux = [];
  let i = 0, k = 0, de = '', http = '';
  const blancs = () => { while (i < m.length && (m.charCodeAt(i) <= 32 || m.charCodeAt(i) === 0xfeff)) i++; };
  blancs();
  if (m.startsWith('#!', i)) { const f = m.indexOf('\n', i); i = f < 0 ? m.length : f; }
  for (;;) {
    blancs();
    ANNOTATION.lastIndex = i;
    const a = ANNOTATION.exec(m);
    if (a) {
      i += a[0].length;
      blancs();
      if (m[i] === '(') { let prof = 0; do { if (m[i] === '(') prof++; else if (m[i] === ')') prof--; i++; } while (prof && i < m.length); }
      continue;
    }
    DIRECTIVE.lastIndex = i;
    const r = DIRECTIVE.exec(m);
    if (!r) break;
    const fin = i + r[0].length;
    while (k < chaines.length && chaines[k].debut < i) k++;
    // Une chaîne entre parenthèses est la condition d'un import, pas une adresse.
    const adresses = [];
    let prof = 0;
    for (let p = i; k < chaines.length && chaines[k].debut < fin; k++) {
      for (; p < chaines[k].debut; p++) if (m[p] === '(') prof++; else if (m[p] === ')') prof--;
      if (!prof) adresses.push(chaines[k].valeur);
    }
    const suite = r[2];
    if (r[1] === 'part') { if (/^\s+of\b/.test(suite)) de = adresses[0] || ''; else morceaux.push(...adresses.slice(0, 1)); }
    else if (r[1] !== 'library') {
      // « show a, b » : chaque nom compte pour une référence.
      const montre = /\bshow\b([\w$\s,]*)/.exec(suite)?.[1].replace(/\bhide\b[^]*/, '').split(',').filter((n) => n.trim()).length || 1;
      for (const u of adresses) imports.push([u, montre]);
      if (adresses[0]?.startsWith('package:http/')) http ||= /\bas\s+([\w$]+)/.exec(suite)?.[1] || '';
    }
    i = fin;
  }
  return { imports, morceaux, de, http };
}

// La classe mère dite par un en-tête, sans son préfixe ni ses arguments génériques.
function mere(entete) {
  let prof = 0, plat = '';
  for (const p of entete.split(/([<>])/)) { if (p === '<') prof++; else if (p === '>') { if (prof) prof--; } else if (!prof) plat += p + ' '; }
  return /\sextends\s+(?:[\w$]+\s*\.\s*)?([\w$]+)/.exec(plat)?.[1];
}

function extraire(t, chemin = '', signaler) {
  const { m, chaines } = masquer(t), { imports, morceaux, de, http } = directives(m, chaines);
  const e = { lang: 'dart', lignes: compterLignes(t), classes: 0 };
  const bases = new Set(), types = [], corps = [];
  for (const r of m.matchAll(TYPE)) if (!/^extension\s+(?!type\b)/.test(r[0])) {
    e.classes++; types.push(r[1]);
    signaler?.(r[1], r.index, 'type');
  }
  const accolades = apparier(m, 123, 125);
  for (const [, entete, , o] of entetes(m, TYPE)) {
    corps.push([o, accolades[o] < 0 ? m.length : accolades[o]]);
    const b = mere(entete);
    if (b) bases.add(b);
  }

  // Une fonction : un nom, ses paramètres, puis un corps. Au premier niveau, ou juste dans un type (méthode).
  const prof = profondeurs(m), paires = apparier(m, 40, 41), dansType = dansPlages(corps);
  let fonctions = 0, methodes = 0;
  for (const r of m.matchAll(APPEL)) {
    const p = prof[r.index], enType = dansType(r.index);
    if (p > 1 || (p === 1 && !enType) || PAS_UNE_FONCTION.has(r[1])) continue;
    const f = paires[r.index + r[0].length - 1];
    if (f < 0) continue;
    CORPS.lastIndex = f + 1;
    if (CORPS.test(m)) {
      // Le motif ASCII peut ne reconnaître que la fin d'un identifiant accentué.
      if (signaler && !/[\p{L}\p{M}]/u.test(m[r.index - 1] ?? '')) signaler(r[1], r.index, p ? 'methode' : 'fonction');
      if (p) methodes++; else fonctions++;
    }
  }
  if (e.classes) e.methodes = methodes; else e.fonctions = fonctions + methodes;   // sans classe : les membres d'une extension
  if (types.length) e.types = types;
  if (bases.size) e.bases = [...bases];
  if (imports.length) e.imports = imports;
  if (morceaux.length) e.morceaux = morceaux;
  if (de) e.partieDe = de;

  e.tests = /_test\.dart$/i.test(chemin) || imports.some(([u]) => PAQUET_TESTS.test(u)) ? compter(TESTS, m) : 0;
  e.branchements = compter(BRANCHEMENTS, m);
  e.externes = compter(RESEAU, m) + (http ? compter(new RegExp(`(?<![\\w$.])${http.replace(/\$/g, '\\$')}\\s*\\.\\s*(?:get|post|put|delete|patch|head|read|readBytes|Client|Request|MultipartRequest)\\s*\\(`, 'g'), m) : 0);
  e.fetch = e.externes;
  e.evenements = compter(EVENEMENTS, m);
  if (imports.some(([u]) => u.startsWith('package:shelf_router/'))) releverRoutes(m, chaines, e);
  Object.assign(e, sqlDesChaines(chaines.map((c) => c.valeur)));
  return e;
}

// Routes de shelf_router : « app.get('/clients/<id>', …) ». Seule l'adresse posée sur l'application est
// retenue : ailleurs, elle dépend d'un préfixe (« mount ») qu'on ne suit pas.
function releverRoutes(m, chaines, e) {
  const adresses = new Map(chaines.map((c) => [c.debut, c.valeur])), chemins = new Set();
  let total = compter(ROUTES_ANNOTEES, m);
  for (const r of m.matchAll(ROUTES)) {
    // L'adresse est masquée : elle commence juste après la parenthèse, ou après des blancs.
    let a;
    for (let i = m.indexOf('(', r.index) + 1, fin = r.index + r[0].length; i < fin && a === undefined; i++) a = adresses.get(i);
    if (!a?.startsWith('/')) continue;
    total++;
    if (r[1] === 'app' && !a.includes('\u0000')) chemins.add(a);
  }
  if (total) { e.routes = total; if (chemins.size) e.chemins = [...chemins]; }
}

// ---- Classement -------------------------------------------------------------------

const DOSSIERS_TESTS = mots('test tests integration_test test_driver');
const DOSSIERS_ECRANS = mots('screen screens page pages view views');
const DOSSIERS_FRONT = mots('widget widgets component components ui presentation');
const DOSSIERS_DONNEES = mots('data model models entity entities database db dao daos dto dtos repository repositories schema schemas migrations');
const DOSSIERS_SERVEUR = mots('service services server api bin tool tools domain');
const DONNEES = mots('Table DataClass GeneratedDatabase HiveObject RealmObject');
// Ce qu'on voit à l'écran : un widget, son état, un dessin, un élément de jeu Flame.
const VISUEL = /Widget$|^(?:State|ConsumerState|CustomPainter|CustomClipper|InheritedNotifier|InheritedModel|FlameGame|Forge2DGame|(?:\w+)?Component|Render(?:Box|Sliver|ObjectElement|ProxyBox|ShiftedBox))$/;

function classer({ nom, base, dossiers }, e) {
  if (e.tests || /_test\.dart$/i.test(nom) || dossiers.some((d) => DOSSIERS_TESTS.has(d))) return { layer: 'server', kind: 'test' };
  if (e.routes) return { layer: 'server', kind: 'routes' };
  const bases = e.bases || [];
  let role = '';
  for (let i = dossiers.length - 1; i >= 0 && !role; i--) {
    const d = dossiers[i];
    role = DOSSIERS_ECRANS.has(d) ? 'ecran' : DOSSIERS_FRONT.has(d) ? 'front' : DOSSIERS_DONNEES.has(d) ? 'data' : DOSSIERS_SERVEUR.has(d) ? 'server' : '';
  }
  // Un écran : un widget que son dossier, son fichier ou son nom dit tel.
  if (bases.some((b) => VISUEL.test(b))) {
    const ecran = bases.some((b) => /Widget$/.test(b)) && (role === 'ecran' || /(?:^|_)(?:screen|page|view)$/i.test(base) || (e.types || []).some((n) => /[a-z\d](?:Screen|Page)$/.test(n)));
    return { layer: 'front', kind: ecran ? 'page' : 'component' };
  }
  if (bases.some((b) => DONNEES.has(b)) || e.sql >= 2 || role === 'data') return { layer: 'data', kind: 'model' };
  if (role === 'ecran' || role === 'front') return { layer: 'front', kind: e.classes || e.partieDe ? 'component' : 'functions' };
  return { layer: 'server', kind: e.classes ? 'class' : 'functions' };
}

// ---- Liens ------------------------------------------------------------------------

const dossierDe = (chemin) => chemin.slice(0, chemin.lastIndexOf('/') + 1);

// Les paquets du projet : nom -> dossiers des pubspec.yaml qui le portent (barre finale, '' à la racine).
function lirePubspecs(racine, recs) {
  const parNom = new Map(), vus = new Set();
  for (const { chemin } of recs) {
    for (let d = dossierDe(chemin); !vus.has(d); d = dossierDe(d.slice(0, -1))) {
      vus.add(d);
      let nom;
      try { nom = /^name[ \t]*:[ \t]*["']?(\w+)/m.exec(fs.readFileSync(path.join(racine, d, 'pubspec.yaml'), 'utf8').replace(/^\uFEFF/, ''))?.[1]; } catch { /* pas de paquet ici */ }
      if (nom) parNom.set(nom, [...(parNom.get(nom) || []), d]);
    }
  }
  return parNom;
}

function relier(recs, ajouter, { racine }) {
  const parChemin = new Map(recs.map((r) => [r.chemin, r])), paquets = lirePubspecs(racine, recs);
  const cible = (adresse, dossier) => {
    let depart = dossier, reste = adresse;
    const p = /^package:(\w+)\/(.+)$/.exec(adresse);
    if (p) {
      // Deux paquets du même nom : celui qui contient le fichier, sinon aucun.
      const tous = paquets.get(p[1]) || [], siens = tous.length > 1 ? tous.filter((d) => dossier.startsWith(d)) : tous;
      if (!siens.length) return null;
      depart = siens.reduce((a, b) => (b.length > a.length ? b : a)) + 'lib/'; reste = p[2];
    } else if (!adresse || adresse.startsWith('/') || /^[a-z][\w+.-]*:/i.test(adresse)) return null;
    const rel = path.posix.normalize(depart + reste);
    return parChemin.get(rel) || null;   // hors du projet (« ../ ») : aucun fichier ne porte ce chemin
  };
  const morceaux = new Map();
  for (const r of recs) {
    const dossier = dossierDe(r.chemin);
    for (const [u, noms] of r.e.imports || []) ajouter(r, cible(u, dossier), 'import', noms);
    morceaux.set(r, new Set((r.e.morceaux || []).map((u) => cible(u, dossier))));
    for (const c of morceaux.get(r)) ajouter(r, c, 'import');
  }
  // « part » et « part of » disent le même lien, une fois de chaque côté : il part de la bibliothèque et compte une fois.
  for (const r of recs) if (r.e.partieDe) {
    const mere = cible(r.e.partieDe, dossierDe(r.chemin));
    if (mere && !morceaux.get(mere).has(r)) ajouter(mere, r, 'import');
  }
}

export default {
  langue: 'dart',
  extensions: ['dart'],
  extraire,
  classer,
  relier,
  contenants: ['feature', 'features', 'screen', 'screens', 'widget', 'widgets', 'presentation', 'domain', 'data', 'integration_test', 'test_driver'],
  parType: ['screen', 'screens', 'widget', 'widgets', 'presentation', 'domain', 'data'],
  entrees: ['main.dart'],
  // Sorties de build_runner, protoc, FlutterFire et des outils de traduction ; copies de travail de Dart.
  genere: (chemin) => /(?:^|\/)(?:\.dart_tool|\.pub-cache|lib\/(?:.*\/)?generated|(?:lib|l10n)\/gen)\/|\.(?:g|freezed|gr|config|mocks|mapper|chopper|gen|pb|pbenum|pbjson|pbserver|pbgrpc)\.dart$|(?:^|\/)(?:generated_plugin_registrant|firebase_options)\.dart$/i.test(chemin),
};
