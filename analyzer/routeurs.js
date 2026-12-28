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
