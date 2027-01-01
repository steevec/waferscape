// Le scan conserve les chemins par routeur. Seule la construction des liens connaît les
// fichiers importés, donc les montages à appliquer (éventuellement plusieurs par routeur).
import { parentheses } from './texte.js';

export function joindreRoute(prefixe, chemin) {
  if (!prefixe || prefixe === '/') return chemin;
  const base = prefixe.endsWith('/') ? prefixe.slice(0, -1) : prefixe;
  return chemin === '/' ? base : base + chemin;
}

// Un nom lié à deux imports différents ne permet pas de choisir le fichier à préfixer.
export function lierNom(noms, nom, spec, membre = '') {
  const ancien = noms.get(nom);
  if (ancien === undefined) noms.set(nom, { spec, membre });
  else if (ancien && (ancien.spec !== spec || ancien.membre !== membre)) noms.set(nom, null);
}

// Chercher le mot-clé hors chaînes et hors appels imbriqués. Lire sa valeur dans le
// code sans commentaires. Une concaténation ou une variable ne donne aucun préfixe sûr.
function prefixePython(code, masque, mot) {
  let profondeur = 0;
  for (const r of masque.matchAll(/[()[\]{}]|\b(?:url_)?prefix\s*=/g)) {
    if ('([{'.includes(r[0])) profondeur++;
    else if (')]}'.includes(r[0])) profondeur--;
    else if (!profondeur && r[0].startsWith(mot)) {
      return /^\s*(['"])(\/[^'"\\\n]*)\1\s*(?:,|$)/.exec(code.slice(r.index + r[0].length))?.[2] ?? null;
    }
  }
  return '';
}

export function routeursPython(code, m, noms, e) {
  const locaux = new Map();
  if (!/\b(?:APIRouter|Blueprint|include_router|register_blueprint)\b/.test(m)) return locaux;
  const fermer = parentheses(m);
  const appels = /\b(?:(\w+)(?:\s*:\s*[\w.]+)?\s*=\s*(?:\w+\.)?(APIRouter|Blueprint)|\.(include_router|register_blueprint))\s*\(/g;
  for (const r of m.matchAll(appels)) {
    const debut = r.index + r[0].length, fin = fermer(debut - 1);
    if (fin < 0) continue;
    const flask = r[2] === 'Blueprint' || r[3] === 'register_blueprint';
    const args = m.slice(debut, fin);
    const prefixe = prefixePython(code.slice(debut, fin), args, flask ? 'url_prefix' : 'prefix');
    if (r[1]) {
      locaux.set(r[1], locaux.has(r[1]) ? null : { flask, prefixe });
      continue;
    }
    if (prefixe === null) continue;
    const ref = /^\s*(?:(?:router|blueprint)\s*=\s*)?([\w.]+)\s*(?:,|$)/.exec(args)?.[1];
    if (!ref) continue;
    const point = ref.lastIndexOf('.');
    const source = noms.get(point < 0 ? ref : ref.slice(0, point));
    const nom = point < 0 ? source?.membre : ref.slice(point + 1);
    if (source && nom) (e.montages ??= []).push({ spec: source.spec, nom, flask, prefixe });
  }
  return locaux;
}

// Un chemin littéral complet : ni concaténation, ni interpolation dans un gabarit.
function cheminJs(valeur) {
  const r = /^\s*(['"`])([^'"`\\\n]*)\1\s*(?:,\s*)?$/.exec(valeur);
  if (!r || (r[1] === '`' && r[2].includes('${'))) return null;
  return r[2].startsWith('/') ? r[2] : '/' + r[2];
}

// Comme pour Fastify, borner la lecture des options même si les appels sont imbriqués.
function optionRoute(code, m, prof, debut, fin, cle, ignorer) {
  const limite = Math.min(fin, debut + 4000);
  for (const r of m.slice(debut, limite).matchAll(/\b(prefix|path)\s*:/g)) {
    const i = debut + r.index;
    if (r[1] !== cle || prof[i] !== prof[debut]) continue;
    // Le path du contrôleur n'est pas à lui seul une déclaration de route.
    ignorer?.add(i);
    const valeur = /^\s*(['"`])[^'"`\\\n]*\1\s*(?=[,}])/.exec(code.slice(i + r[0].length, limite));
    return valeur && cheminJs(valeur[0]);
  }
  return null;
}

export function prefixesJs(code, m, prof, fermer) {
  const locaux = new Map();
  const creation = /\b(?:const|let|var)\s+([\w$]+)\s*=\s*new\s+(Router|Hono)\s*\(/g;
  const base = /\s*\.basePath\s*\(/y;
  for (const r of m.matchAll(creation)) {
    const debut = r.index + r[0].length, fin = fermer(debut - 1);
    if (fin < 0) continue;
    let prefixe = null;
    if (r[2] === 'Router') {
      const objet = /^\s*\{/.exec(m.slice(debut, fin));
      if (objet) prefixe = optionRoute(code, m, prof, debut + objet[0].length, fin, 'prefix');
    } else {
      base.lastIndex = fin + 1;
      if (base.test(m)) {
        const finBase = fermer(base.lastIndex - 1);
        if (finBase >= 0) prefixe = cheminJs(code.slice(base.lastIndex, finBase));
      }
    }
    // Un homonyme dans une autre portée rend le préfixe incertain.
    locaux.set(r[1], locaux.has(r[1]) ? null : prefixe);
  }
  return locaux;
}

export function routesDecorateurs(code, m, prof, fermer, classes, chemins) {
  const ignorer = new Set();
  if (!m.includes('@')) return ignorer;
  const controleurs = new Map();
  const suivant = /\s*(?:@((?:[\w$]+\.)*[\w$]+)\s*\(|(?:export\s+(?:default\s+)?)?(?=(?:abstract\s+)?class\b))/y;
  for (const r of m.matchAll(/@(?:[\w$]+\.)*Controller\s*\(/g)) {
    const debut = r.index + r[0].length, fin = fermer(debut - 1);
    if (fin < 0) continue;
    const args = code.slice(debut, fin), objet = /^\s*\{/.exec(args);
    const prefixe = objet ? optionRoute(code, m, prof, debut + objet[0].length, fin, 'path', ignorer)
      : args.trim() ? cheminJs(args) : '/';
    if (!prefixe) continue;
    // Sauter les autres décorateurs de classe avec les parenthèses déjà appariées.
    suivant.lastIndex = fin + 1;
    let suite;
    while ((suite = suivant.exec(m))) {
      if (!suite[1]) {
        controleurs.set(suivant.lastIndex, prefixe);
        break;
      }
      if (/(?:^|\.)Controller$/.test(suite[1])) break;
      const f = fermer(suivant.lastIndex - 1);
      if (f < 0) break;
      suivant.lastIndex = f + 1;
    }
  }
  // Même parcours par profondeur que pour le comptage des méthodes dans scan.js.
  const parNiveau = new Map();
  let k = 0;
  for (const r of m.matchAll(/@(?:[\w$]+\.)*(Get|Post|Put|Patch|Delete|All|Route)\s*\(/g)) {
    while (k < classes.length && classes[k][1] < r.index) {
      const [, o, fin, pos] = classes[k++];
      parNiveau.set(prof[o], { fin, prefixe: controleurs.get(pos) });
    }
    const classe = parNiveau.get(prof[r.index]);
    const debut = r.index + r[0].length, fin = fermer(debut - 1);
    if (fin < 0) continue;
    const args = code.slice(debut, fin);
    if (classe?.prefixe && r.index < classe.fin && r[1] !== 'Route') {
      const chemin = args.trim() ? cheminJs(args) : '/';
      if (chemin) chemins.add(joindreRoute(classe.prefixe, chemin));
    } else if (r[1] !== 'All') {
      const chemin = /^\s*(['"`])(\/[^'"`\n]*)\1/.exec(args)?.[2];
      if (chemin) chemins.add(chemin);
    }
  }
  return ignorer;
}

export function montagesExpress(code, m, e) {
  if (!/\.use\s*\(/.test(m)) return;
  const noms = new Map();
  for (const r of code.matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*require\s*\(\s*(['"])([^'"\n]+)\2\s*\)(?![ \t]*[.(\[])/g)) {
    if (m[r.index] === code[r.index]) lierNom(noms, r[1], r[3]);
  }
  for (const r of code.matchAll(/\bimport\s+(?:([\w$]+)|\{([^{}]*)\})\s+from\s*(['"])([^'"\n]+)\3/g)) {
    if (m[r.index] !== 'i') continue;
    if (r[1]) lierNom(noms, r[1], r[4]);
    else for (const partie of r[2].split(',')) {
      const [membre, alias] = partie.trim().split(/\s+as\s+/);
      if (membre) lierNom(noms, alias || membre, r[4], membre);
    }
  }
  const usage = /\.use\s*\(\s*(['"])(\/[^'"\\\n]*)\1\s*,\s*(?:require\s*\(\s*(['"])([^'"\n]+)\3\s*\)|([\w$]+))\s*(?:,\s*)?\)/g;
  for (const r of code.matchAll(usage)) {
    if (m[r.index] !== '.') continue;
    const source = r[4] ? { spec: r[4] } : noms.get(r[5]);
    if (source) (e.montages ??= []).push({ spec: source.spec, nom: source.membre || '', prefixe: r[2] });
  }
}

export function appliquerMontages(recs, dossierDe, resoudrePy, resoudreJs) {
  const parFichier = new Map(), index = new Map();
  for (const r of recs) {
    if (!r.e.montages || r.kind === 'test' || r.role?.kind === 'test') continue;
    const dossier = dossierDe(r.chemin);
    for (const montage of r.e.montages) {
      const { spec, flask, prefixe } = montage;
      const py = flask !== undefined;
      const cible = py ? resoudrePy(spec, dossier, true)[0]?.[0] : resoudreJs(spec, dossier);
      const groupes = cible?.e.routeurs;
      if (!groupes) continue;
      if (!index.has(cible)) index.set(cible, new Map(groupes.map((g) => [g.nom, g])));
      const nom = montage.nom || cible.e.exportRouteur || (groupes.length === 1 && groupes[0].nom);
      const groupe = index.get(cible).get(nom);
      if (!groupe || groupe.flask !== flask || (!flask && groupe.prefixe === null)) continue;
      if (!parFichier.has(cible)) parFichier.set(cible, new Map());
      const montes = parFichier.get(cible);
      if (!montes.has(groupe)) montes.set(groupe, new Set());
      montes.get(groupe).add(flask ? prefixe || groupe.prefixe : joindreRoute(prefixe, groupe.prefixe || '/'));
    }
  }
  for (const [r, montes] of parFichier) {
    const chemins = new Set(r.e.horsRouteurs);
    for (const groupe of r.e.routeurs) {
      for (const prefixe of montes.get(groupe) || [groupe.prefixe]) {
        for (const chemin of groupe.chemins) chemins.add(joindreRoute(prefixe, chemin));
      }
    }
    r.e = { ...r.e, chemins: [...chemins], routes: chemins.size };
  }
}
