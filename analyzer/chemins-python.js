// Waferscape — les fichiers qu'un script Python désigne par leur chemin.
//
// « os.path.join(ICI, "outil.sh") », « Path(__file__).parent / "page.html" », « .with_name("x.py") »,
// « .parents[1] / "a/b.py" », ou un chemin absolu écrit en dur. Une expression n'est relevée que si elle se lit
// EN ENTIER : un morceau inconnu, et elle ne désigne rien. Les variables affectées dans le fichier sont suivies,
// sauf celles qui peuvent valoir autre chose (deux valeurs, paramètre, boucle, « with … as »).
//
// Une valeur est soit { lit } (un texte), soit un chemin { haut, reste, objet } : `haut` compte les remontées
// depuis le fichier (0 : le fichier lui-même, 1 : son dossier), -1 pour un chemin absolu ; `reste` est la suite, non
// normalisée (dirname("a/..") vaut "a", comme en Python) ; `objet` est vrai pour un Path, faux pour une chaîne.
//
// Le coût reste linéaire : une expression illisible est reprise au mot suivant, mais chacune est bornée en profondeur,
// en nombre de morceaux et en longueur (« B = A + A », répété, doublerait à chaque ligne).

import { finChaine } from './texte.js';

const PROFONDEUR = 12, MORCEAUX = 40, LONGUEUR = 1000;
const FONCTION = /(?:(?:(?:os\.)?path|osp|posixpath|ntpath)\.)?(join|dirname|abspath|realpath|normpath)\s*\(|(?:pathlib\.)?(?:Pure)?(?:Posix|Windows)?(Path)\s*\(|(?:os\.)?(fspath)\s*\(|(str)\s*\(/y;
const PARENT_ECRIT = /os\.(?:path\.)?pardir\b/y;
const NOM = /[\p{L}_][\p{L}\p{N}_]*/uy;
const PREFIXE = /[rRbBuUfF]{0,2}(?=["'])/y;
const ABSOLU = /^(?:[A-Za-z]:)?\//;
// Méthodes d'un Path qui en rendent un autre, non suivies : l'expression ne désigne plus ce qu'on a lu.
const AUTRE_CHEMIN = /^(?:with_stem|with_segments|parents|relative_to|expanduser|readlink|rename|replace)$/;

// Résout « . » et « .. » de `reste` ; ce qui remonte au-delà passe dans `haut`.
function normal(v) {
  const pile = [];
  let haut = v.haut;
  for (const s of v.reste.split('/')) {
    if (!s || s === '.') continue;
    if (s !== '..') pile.push(s);
    else if (pile.length) pile.pop();
    else if (haut >= 0) haut++;
  }
  return { ...v, haut, reste: (haut < 0 && v.reste.startsWith('/') ? '/' : '') + pile.join('/') };
}

function parent(v) {
  const reste = v.reste.replace(/\/+$/, '');
  if (!reste) return v.haut < 0 ? null : { ...v, haut: v.haut + 1, reste: '' };
  return { ...v, reste: reste.slice(0, Math.max(0, reste.lastIndexOf('/'))) };
}

const depuisTexte = (lit, objet) => (ABSOLU.test(lit) ? { haut: -1, reste: lit, objet } : { lit });

// « a » puis « b » : un second chemin absolu remplace le premier.
function joindre(a, b) {
  if (!a || !b) return null;
  if (b.lit === undefined) return b.haut < 0 ? { ...b, objet: a.objet } : null;
  if (a.lit !== undefined) return { lit: a.lit ? a.lit + '/' + b.lit : b.lit };
  return { ...a, reste: a.reste ? a.reste + '/' + b.lit : b.lit };
}

function coller(a, b) {
  if (!a || !b || b.lit === undefined && b.haut >= 0) return null;
  const suite = b.lit ?? b.reste;
  if (a.lit !== undefined) return { lit: a.lit + suite };
  // « ICI + "x.py" » sans barre oblique nomme un voisin du dossier, pas un fichier dedans.
  if (!a.reste && !suite.startsWith('/')) return null;
  return { ...a, reste: a.reste + suite };
}

// code : commentaires masqués ; m : chaînes masquées aussi ; litteraux : position de chaque chaîne ;
// chemin : celui du fichier, pour with_suffix. Rend des chemins relatifs au dossier du fichier, ou absolus.
export function releverDesignesPython(code, m, litteraux, chemin = '') {
  const designes = new Set();
  const absolus = litteraux.filter((p) => /^["'](?:[A-Za-z]:[\\/]|\/)/.test(code.slice(p, p + 4)));
  if (!absolus.length && !m.includes('__file__')) return designes;
  const variables = new Map();
  let i = 0, morceaux = 0;

  const lire = (motif) => { motif.lastIndex = i; const r = motif.exec(code); if (r) i = motif.lastIndex; return r; };
  // Hors parenthèses, une fin de ligne termine l'expression.
  const blancs = (prof) => { while (code[i] === ' ' || code[i] === '\t' || (prof && (code[i] === '\n' || code[i] === '\r'))) i++; };

  // Une ou plusieurs chaînes accolées ; null si l'une est à trou ou sur plusieurs lignes.
  function chaine(prof) {
    let texte = '';
    for (;;) {
      const prefixe = lire(PREFIXE);
      if (!prefixe) return texte;
      const q = code[i], fin = finChaine(code, i, q, true);
      if (code.startsWith(q + q + q, i) || code[fin - 1] !== q || fin - i > LONGUEUR) return null;
      const corps = code.slice(i + 1, fin - 1);
      if (/f/i.test(prefixe[0]) && corps.includes('{')) return null;
      texte += corps.replace(/\\+/g, '/');
      i = fin;
      blancs(prof);
    }
  }

  // Les arguments jusqu'à la parenthèse fermante, tous lisibles ; null sinon.
  function arguments_(prof) {
    const valeurs = [];
    for (;;) {
      blancs(prof);
      if (code[i] === ')') { i++; return valeurs; }
      const v = expression(prof);
      if (!v) return null;
      valeurs.push(v);
      blancs(prof);
      if (code[i] === ',') i++;
      else if (code[i] !== ')') return null;
    }
  }

  function appel(nom, prof) {
    const a = arguments_(prof);
    if (!a || !a.length) return null;
    if (nom === 'join' || nom === 'Path') {
      const v = a.reduce(joindre);
      return v && v.lit === undefined ? { ...v, objet: nom === 'Path' } : v;
    }
    if (a.length > 1) return null;
    const [v] = a;
    if (nom === 'str' || nom === 'fspath') return v.lit === undefined ? { ...v, objet: false } : v;
    // Un texte relatif dépend du dossier de lancement.
    if (v.lit !== undefined) return null;
    return nom === 'dirname' ? parent(v) : normal(v);
  }

  function atome(prof) {
    if (++morceaux > MORCEAUX) return null;
    if (code[i] === '(') {
      i++; blancs(prof + 1);
      const v = expression(prof + 1);
      blancs(prof + 1);
      return v && code[i] === ')' ? (i++, v) : null;
    }
    PREFIXE.lastIndex = i;
    if (PREFIXE.test(code)) { const t = chaine(prof); return t === null ? null : depuisTexte(t, false); }
    const f = lire(FONCTION);
    if (f) return appel(f[1] || f[2] || f[3] || f[4], prof + 1);
    if (lire(PARENT_ECRIT)) return { lit: '..' };
    const nom = lire(NOM)?.[0];
    return nom === '__file__' ? { haut: 0, reste: '', objet: false } : variables.get(nom) || null;
  }

  function membre(prof) {
    let v = atome(prof);
    while (v) {
      const avant = i;
      blancs(prof);
      if (code[i] === '[') return null;
      if (code[i] !== '.') { i = avant; return v; }
      if (!v.objet) return null;
      i++;
      const nom = lire(NOM)?.[0];
      if (nom === 'parent') v = parent(v);
      else if (nom === 'parents' && code[i] === '[') {
        const n = lire(/\[\s{0,9}(\d{1,2})\s{0,9}\]/y);
        if (!n) return null;
        for (let k = Number(n[1]); v && k >= 0; k--) v = parent(v);
      } else if (nom === 'resolve' || nom === 'absolute' || nom === 'as_posix') {
        if (!lire(/\s{0,99}\([^()]{0,40}\)/y)) return null;
        v = nom === 'resolve' ? normal(v) : { ...v, objet: nom === 'absolute' };
      } else if (nom === 'joinpath' || nom === 'with_name' || nom === 'with_suffix') {
        if (!lire(/\s{0,99}\(/y)) return null;
        const a = arguments_(prof + 1);
        if (!a) return null;
        if (nom === 'joinpath') { v = [v, ...a].reduce(joindre); continue; }
        if (a.length !== 1 || a[0].lit === undefined) return null;
        const complet = v.reste || (v.haut === 0 ? chemin : ''), dossier = parent(v);
        const base = complet.slice(complet.lastIndexOf('/') + 1);
        if (nom === 'with_suffix' && !base) return null;
        v = joindre(dossier, { lit: nom === 'with_name' ? a[0].lit : base.replace(/(?!^)\.[^.]*$/, '') + a[0].lit });
      } else if (!nom || AUTRE_CHEMIN.test(nom)) return null;
      else { i = avant; return v; }   // .read_text(), .exists()… : le chemin est lu jusqu'au bout
    }
    return null;
  }

  function expression(prof) {
    if (prof > PROFONDEUR) return null;
    let somme = null;
    for (;;) {
      let v = membre(prof);
      for (;;) {
        if (!v) return null;
        blancs(prof);
        if (code[i] !== '/') break;
        i++; blancs(prof);
        v = joindre(v, membre(prof));
      }
      somme = somme ? coller(somme, v) : v;
      if (!somme || (somme.lit ?? somme.reste).length > LONGUEUR || code[i] === '%' || code[i] === '*') return null;
      if (code[i] !== '+') return somme;
      i++; blancs(prof);
    }
  }

  const depuis = (position) => { i = position; morceaux = 0; return expression(0); };
  const garder = (v) => {
    if (!v || v.lit !== undefined) return;
    const { haut, reste } = normal(v);
    if (haut < 0) { if (/\/[^/]+\.\w{1,10}$/.test(reste)) designes.add(reste); }
    else if (reste) designes.add('../'.repeat(Math.max(0, haut - 1)) + reste);
  };

  // 1. Les variables, dans l'ordre du fichier.
  const incertaines = new Set();
  const noms = (texte) => { for (const n of texte.matchAll(/[\p{L}_][\p{L}\p{N}_]*/gu)) incertaines.add(n[0]); };
  for (const r of m.matchAll(/\bfor\b([^\n:]{1,200}?)\bin\b|\blambda\b([^:\n]{0,200}):|\bas\s+([\p{L}\p{N}_]+)|^[ \t]*([\p{L}\p{N}_]+(?:[ \t]*,[ \t]*[\p{L}\p{N}_]+)+)[ \t]*=(?!=)|(?<![\p{L}\p{N}_])([\p{L}\p{N}_]+)[ \t]*(?::|\/\/?|[\-+*%&|^@])=/gmu)) noms(r[1] || r[2] || r[3] || r[4] || r[5] || '');
  const definitions = /\bdef\s+[\p{L}\p{N}_]+\s*\(/gu;
  let r;
  while ((r = definitions.exec(m))) {
    // Les paramètres : un nom qui suit « ( », « , » ou « * » au premier niveau (pas une valeur par défaut).
    const debut = r.index + r[0].length, fin = Math.min(m.length, debut + 3000);
    let prof = 1, attendu = true;
    for (let k = debut; k < fin && prof > 0; k++) {
      const c = m[k];
      if ('([{'.includes(c)) prof++;
      else if (')]}'.includes(c)) prof--;
      else if (prof === 1 && c === ',') attendu = true;
      else if (attendu && prof === 1 && !/[\s*/]/.test(c)) {
        NOM.lastIndex = k;
        const n = NOM.exec(m);
        if (n) { incertaines.add(n[0]); k += n[0].length - 1; }
        attendu = false;
      }
      definitions.lastIndex = k;
    }
  }
  // « cwd=ICI » seul sur sa ligne dans un appel n'est pas une affectation : la parenthèse est ouverte.
  let ouvertes = 0;
  for (const r of m.matchAll(/^[ \t]*([\p{L}_][\p{L}\p{N}_]*)[ \t]*(?::[^=\n]{1,100})?=(?!=)|[([{]|[)\]}]/gmu)) {
    if (!r[1]) { ouvertes = Math.max(0, ouvertes + ('([{'.includes(r[0]) ? 1 : -1)); continue; }
    if (ouvertes || incertaines.has(r[1])) continue;
    i = r.index + r[0].length;
    blancs(0);
    let v = depuis(i);
    blancs(0);
    if (i < code.length && !/[\n\r;]/.test(code[i])) v = null;
    const connue = variables.get(r[1]);
    const pareille = connue && v && connue.lit === v.lit && connue.haut === v.haut && connue.reste === v.reste && connue.objet === v.objet;
    variables.set(r[1], !variables.has(r[1]) || pareille ? v : null);
  }

  // 2. Les expressions, chacune depuis son premier mot ; illisible, elle est reprise au mot suivant.
  const debuts = /(?<![\p{L}\p{N}_.])[\p{L}_][\p{L}\p{N}_]*|(?<![\p{L}\p{N}_)\]])\(/gu;
  const lus = [];   // [début, fin] des expressions lues
  while ((r = debuts.exec(m))) {
    const v = depuis(r.index);
    if (v) { garder(v); lus.push([r.index, i]); debuts.lastIndex = Math.max(i, debuts.lastIndex); }
  }
  // Les chemins absolus écrits seuls ; ceux d'une expression déjà lue, ou la suite d'une somme (« nom + "/x.py" »), n'en sont pas.
  let lu = 0, k = 0;
  for (const p of absolus) {
    while (k < lus.length && lus[k][1] <= p) k++;
    if (p < lu || (k < lus.length && lus[k][0] <= p) || /\+\s*$/.test(code.slice(Math.max(0, p - 20), p))) continue;
    garder(depuis(p));
    lu = i;
  }
  return designes;
}
