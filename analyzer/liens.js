// Waferscape — les dépendances entre fichiers, devenues des liens.
//
// Un lien est une paire d'éléments et une nature : include, import, http, call, path, sql, fk. Il en va au
// plus un par paire (la visionneuse dessine un tube par paire) : quand deux natures se rencontrent,
// la plus structurante gagne, dans l'ordre ci-dessus. Les adresses sont résolues sans toucher au
// disque : extensions et index compris, puis sans tenir compte de la casse, jamais au-delà.
// `refs` compte les références distinctes relevées dans le code pour cette paire, dans les deux sens
// et toutes natures confondues (un nom de fonction appelé, chaque nom qu'un import JS ou Python fait
// entrer, une classe employée, une adresse, une table citée, une clé étrangère) : c'est lui qui règle la cadence des impulsions. Une carte déduite du code, pas
// une mesure d'exécution : un appel écrit une fois dans une boucle compte pour un.
// Le sens (from → to) est celui de la nature retenue. Deux champs facultatifs, pour les imports et inclusions :
// `deferred` (vrai) quand aucun de ceux de from vers to n'est exécuté au chargement (import(), require dans une
// fonction, import de types, import Python dans une fonction ou sous TYPE_CHECKING ; en C#, type employé sans en hériter ;
// les autres langages ne sont pas distingués), et `back` quand to dépend aussi de from : 'load' au chargement, 'deferred' sinon. Sans `back`, deux
// fichiers qui s'importent l'un l'autre, un seul lien pour la paire, ne feraient pas une boucle (viewer/boucles.js).
// `backKind` dit la nature du retour quand elle n'est pas `kind` : a inclut b, qui importe une classe de a.

import { CONFIG_JS } from './classer.js';
import { appliquerMontages } from './routeurs.js';
import { monterRoutesPhp } from './routes-php.js';
import { ciblesDePaquet } from './paquets.js';
import { LANGAGES } from './langages/index.js';
import { NATURES } from '../viewer/plafond.js';

// Racines d'où le serveur web sert ses fichiers : une adresse « /js/app.js » y est cherchée.
const RACINES_WEB = ['', 'public/', 'static/', 'www/', 'web/', 'webroot/', 'htdocs/', 'assets/', 'resources/'];
const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.css', '.scss', '.less', '.py', '.php', '.html', '.htm'];
const STYLES = ['.scss', '.sass', '.less', '.css', '.styl', '.pcss'];
// En TypeScript ESM (NodeNext), un import nomme le fichier produit : « ./util.js » désigne util.ts.
const SOURCES_TS = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };
// Tronçon de route qui reçoit une valeur : {id}, :id, <int:id>, (?P<id>…).
const PARAMETRE = /^\{.*\}$|^:|^<.*>$|^\(.*\)$/;

// Résout « . » et « .. » ; null si le chemin quitte la racine du projet.
function normaliser(rel) {
  const pile = [];
  for (const s of rel.split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') { if (!pile.length) return null; pile.pop(); } else pile.push(s);
  }
  return pile.join('/');
}

const dossierDe = (chemin) => chemin.slice(0, chemin.lastIndexOf('/') + 1);

// Chaque racine de gabarits identifie son application. Pour les homonymes, remonter
// depuis le fichier appelant plutôt que de parcourir toutes les applications à chaque lien.
function racineGabarit(nom) {
  if (nom.endsWith('.blade.php')) return 'resources/views/';
  return /\.ejs$/i.test(nom) ? 'views/' : 'templates/';
}

function indexGabarits(recs, parChemin) {
  const index = new Map();
  for (const r of recs) {
    if (r.langue !== 'html' && !r.chemin.endsWith('.blade.php')) continue;
    const dossier = racineGabarit(r.chemin);
    const i = ('/' + r.chemin).lastIndexOf('/' + dossier);
    if (i < 0) continue;
    const nom = dossier + r.chemin.slice(i + dossier.length);
    if (!index.has(nom)) index.set(nom, new Map());
    index.get(nom).set(r.chemin.slice(0, i), r);
  }
  return (source, nom) => {
    // EJS résout include depuis la vue elle-même, même hors du dossier views.
    if (/\.ejs$/i.test(source.chemin)) {
      if (nom.startsWith('/')) return null;
      return parChemin.get(normaliser(dossierDe(source.chemin) + nom));
    }
    const candidats = index.get(racineGabarit(nom) + nom);
    if (!candidats) return null;
    if (candidats.size === 1) return candidats.values().next().value;
    let d = dossierDe(source.chemin);
    while (d && !candidats.has(d)) d = dossierDe(d.slice(0, -1));
    return candidats.get(d);
  };
}
const segments = (u) => u.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).map((s) => s.toLowerCase());
const dernier = (s) => s.slice(s.lastIndexOf('\\') + 1);

// recs : fichiers classés, portant n (numéro d'élément), chemin, langue, couche (layer), module et relevé (e).
// initsPy : chemins de tous les « __init__.py », vides compris (ceux-là ne sont pas dans recs).
// tables : tables gardées, portant n, nom, fks. Rend { liens: [{ from, to, kind, refs, deferred?, back?, backKind? }] }.
export function construireLiens({ recs, tables, aliasTs, verbatim = new Map(), paquets = { parDossier: new Map(), parNom: new Map() }, initsPy = [], racine = '' }) {
  const parChemin = new Map(), insensibles = new Map(), parBase = new Map(), parNom = new Map(), parFqn = new Map(), parDef = new Map(), parTable = new Map();
  for (const r of recs) {
    parChemin.set(r.chemin, r);
    if (!insensibles.has(r.chemin.toLowerCase())) insensibles.set(r.chemin.toLowerCase(), r);
    const b = r.chemin.slice(r.chemin.lastIndexOf('/') + 1).toLowerCase();
    if (!parBase.has(b)) parBase.set(b, []);
    parBase.get(b).push(r);
    if (r.langue === 'php') {
      for (const t of r.e.types || []) {
        const k = t.toLowerCase();
        if (!parFqn.has(k)) parFqn.set(k, r);
        const c = dernier(k);
        if (!parNom.has(c)) parNom.set(c, []);
        parNom.get(c).push(r);
      }
      for (const d of r.e.def || []) if (!parDef.has(d)) parDef.set(d, r);
    }
  }
  for (const t of tables) parTable.set(t.nom.toLowerCase(), t);

  // Cherche un fichier du projet : tel quel, sans casse, avec chaque extension, puis son index. Le même
  // import est cherché par des centaines de fichiers : chaque cible n'est résolue qu'une fois
  // (sans ce souvenir, 1,8 s à chaud sur un projet public de 2 782 fichiers Python, mesuré le 16/12/2026).
  const exact = (c) => parChemin.get(c) || insensibles.get(c.toLowerCase());
  const memo = new Map();
  const chercher = (cible) => {
    if (!cible) return null;
    let r = memo.get(cible);
    if (r === undefined) {
      r = exact(cible);
      for (const x of EXTENSIONS) r ||= exact(cible + x);
      for (const x of EXTENSIONS) r ||= exact(cible + '/index' + x);
      memo.set(cible, r ||= null);
    }
    return r;
  };

  // Un fichier désigné par son chemin, relatif au dossier du script ; en Python, il peut aussi être absolu : sous la
  // racine du projet, ou rien. En JS, join(__dirname, '/a.js') reste sous le dossier.
  const prefixeRacine = racine.replace(/\\/g, '/').replace(/\/*$/, '/').toLowerCase();
  const designe = (s, dossier, absolu = false) => {
    if (absolu && /^(?:[a-z]:)?\//i.test(s)) return prefixeRacine !== '/' && s.toLowerCase().startsWith(prefixeRacine) ? exact(s.slice(prefixeRacine.length)) : null;
    const c = normaliser(dossier + s);
    return c ? exact(c) : null;
  };

  // Un import de code : le fichier nommé s'il existe, sinon la source TypeScript qui le produit.
  const chercherImport = (cible) => {
    if (!cible) return null;
    const ext = cible.match(/\.[cm]?jsx?$/i)?.[0];
    if (ext && !exact(cible)) {
      const base = cible.slice(0, -ext.length);
      for (const x of SOURCES_TS[ext.toLowerCase()] || []) { const r = exact(base + x); if (r) return r; }
    }
    return chercher(cible);
  };

  // Les chemins qu'un nom ni relatif ni absolu peut désigner : alias, puis paquets du dépôt.
  const ciblesAlias = (spec, dossier) => {
    const essais = [];
    // Le tsconfig le plus proche du fichier l'emporte ; hors de toute portée, ceux qui restent sont essayés.
    const possibles = aliasTs.filter(([prefixe]) => spec.startsWith(prefixe));
    let proche = null;
    for (const a of possibles) {
      if (dossier.startsWith(a[2] || '') && (!proche || (a[2] || '').length > (proche[2] || '').length)) proche = a;
    }
    for (const [prefixe, cibles] of proche ? [proche] : possibles.filter((a) => a[0] === possibles[0][0])) {
      for (const c of cibles) essais.push(c + spec.slice(prefixe.length));
    }
    // « $lib » : l'alias que SvelteKit écrit dans .svelte-kit/, généré et ignoré — src/lib de l'application.
    if (!possibles.some((a) => a[0].startsWith('$lib')) && (spec === '$lib' || spec.startsWith('$lib/'))) {
      const i = ('/' + dossier).lastIndexOf('/src/');
      return [...essais, (i < 0 ? '' : dossier.slice(0, i)) + 'src/lib' + spec.slice(4)];
    }
    // Un paquet voisin du dépôt, ou un « #… » déclaré par le package.json le plus proche.
    return essais.concat(ciblesDePaquet(spec, dossier, paquets));
  };

  const resoudreJs = (spec, dossier) => {
    if (spec.startsWith('.')) return chercherImport(normaliser(dossier + spec));
    if (spec.startsWith('/')) return chercherImport(spec.slice(1));
    for (const c of ciblesAlias(spec, dossier)) { const t = chercherImport(normaliser(c)); if (t) return t; }
    return null;
  };

  // Une feuille nommée par une autre : le chemin tel quel ou avec une extension de style (celle du
  // fichier qui importe d'abord), le partiel « _nom » de Sass, puis l'index du dossier.
  const feuille = (c) => { const r = c && exact(c); return r && r.langue === 'css' ? r : null; };
  const chercherStyle = (cible, ext) => {
    if (!cible) return null;
    const d = dossierDe(cible), nom = cible.slice(d.length);
    if (STYLES.some((x) => nom.toLowerCase().endsWith(x))) return feuille(cible) || feuille(d + '_' + nom);
    const exts = STYLES.includes(ext) ? [ext, ...STYLES] : STYLES;
    for (const x of exts) { const r = feuille(cible + x) || feuille(d + '_' + nom + x); if (r) return r; }
    for (const x of exts) { const r = feuille(cible + '/_index' + x) || feuille(cible + '/index' + x); if (r) return r; }
    return null;
  };
  // « @import », « @use » : depuis le dossier du fichier, sinon alias et paquets du dépôt. Une adresse
  // distante, un module « sass:… » ou un paquet externe ne mènent nulle part.
  const resoudreStyle = (spec, chemin) => {
    if (/^(?:[a-z][\w+.-]*:|\/\/)|[#@]\{/i.test(spec)) return null;
    let s = spec.split(/[?#]/)[0];
    if (s.startsWith('~') && !s.startsWith('~/')) s = s.slice(1); // « ~paquet » : notation de webpack.
    const dossier = dossierDe(chemin), ext = chemin.slice(chemin.lastIndexOf('.')).toLowerCase();
    const essais = s.startsWith('/') ? RACINES_WEB.map((r) => r + s.slice(1)) : [dossier + s, ...(s.startsWith('.') ? [] : ciblesAlias(s, dossier))];
    for (const c of essais) { const t = chercherStyle(normaliser(c), ext); if (t) return t; }
    return null;
  };

  // Disposition « src/ » de Python : src/ (à tout niveau, pour un monorepo) et lib/ (à la racine) sont
  // des racines d'import quand ils portent un paquet sans en être un. Seuls ces paquets de premier
  // niveau s'y cherchent : un module standard ou externe ne rejoint pas un homonyme plus profond.
  const inits = new Set(initsPy), racinesPy = new Map();
  for (const f of initsPy) {
    const m = f.match(/^((?:.*\/)?src\/|lib\/)([^/]+)\/__init__\.py$/);
    if (!m || inits.has(m[1] + '__init__.py')) continue;
    if (!racinesPy.has(m[2])) racinesPy.set(m[2], []);
    racinesPy.get(m[2]).push(m[1]);
  }
  // Plusieurs racines portent ce paquet : celle du projet le plus proche qui contient le fichier, sinon aucune.
  const racinePy = (paquet, dossier) => {
    const racines = racinesPy.get(paquet) || [];
    if (racines.length < 2) return racines[0];
    let choix, long = -1;
    for (const r of racines) {
      const projet = r.slice(0, -4); // « src/ » et « lib/ » : quatre caractères.
      if (dossier.startsWith(projet) && projet.length > long) { choix = r; long = projet.length; }
    }
    return choix;
  };

  // Évite de chercher chaque nom importé sous chaque ancêtre où le module est absent.
  // Un sous-paquet peut être le seul membre visible d'un dossier sans __init__.py.
  const basesPy = new Set();
  for (const r of recs) if (r.langue === 'py') {
    const chemin = r.chemin.toLowerCase();
    basesPy.add(chemin.slice(0, -3));
    const dossier = dossierDe(chemin).slice(0, -1);
    basesPy.add(dossier);
    if (chemin.endsWith('/__init__.py')) basesPy.add(dossierDe(dossier).slice(0, -1));
  }

  // « from c import x, y » : chaque sous-module reçoit sa référence, les autres noms
  // comptent ensemble pour c. Un sous-paquet vide ne doit rien reporter sur son parent.
  const memoPy = new Map();
  const modulePy = (c, noms = '') => {
    if (!basesPy.has(c.toLowerCase())) return [];
    const cle = c + ':' + noms;
    const cache = memoPy.get(cle);
    if (cache) return cache;
    const prefixe = c ? c + '/' : '';
    const parent = exact(c + '.py') || exact(prefixe + '__init__.py');
    const cibles = [];
    let restants = noms ? 0 : 1; // « import c » vaut une référence.
    if (noms) for (const nom of noms.split(',')) {
      const n = nom.trim();
      if (!n) continue;
      const base = prefixe + n, init = base + '/__init__.py';
      const membre = exact(base + '.py') || exact(init);
      if (membre) cibles.push([membre, 1]);
      else if (!inits.has(init)) restants++;
    }
    if (parent && restants) cibles.push([parent, restants]);
    memoPy.set(cle, cibles);
    return cibles;
  };

  // « package.module » depuis la racine puis chaque dossier ancêtre, enfin les racines sources ;
  // « .module:nom » depuis le dossier du fichier.
  const resoudrePy = (spec, dossier, unique = false) => {
    const [nom, noms] = spec.split(':'), parts = dossier.split('/').filter(Boolean), relatif = nom.startsWith('.');
    const niveaux = relatif ? nom.match(/^\.+/)[0].length - 1 : 0;
    if (niveaux > parts.length) return [];
    const base = (relatif ? nom.replace(/^\.+/, '') : nom).replace(/\./g, '/');
    // Pour un montage, ne pas renommer les routes si deux modules conviennent.
    const candidats = new Map();
    for (let i = 0; i <= (relatif ? 0 : parts.length); i++) {
      const c = [...parts.slice(0, parts.length - niveaux - i), base].filter(Boolean).join('/');
      const t = modulePy(c, noms);
      if (t.length && !unique) return t;
      for (const paire of t) candidats.set(paire[0], paire);
    }
    const source = relatif ? undefined : racinePy(base.split('/')[0], dossier);
    const t = source ? modulePy(source + base, noms) : [];
    if (!unique) return t;
    for (const paire of t) candidats.set(paire[0], paire);
    return candidats.size === 1 ? [...candidats.values()] : [];
  };

  // include : [littéral, niveaux au-dessus du dossier du fichier, depuis la racine du projet].
  const resoudreInclude = ([lit, haut, racine], dossier) => {
    const parts = dossier.split('/').filter(Boolean);
    const cibles = racine ? [lit, ...RACINES_WEB.map((r) => r + lit)] : [[...parts.slice(0, Math.max(0, parts.length - haut)), lit].join('/'), lit];
    for (const c of cibles) { const r = chercher(normaliser(c)); if (r) return r; }
    const l = parBase.get(lit.split('/').pop().toLowerCase()) || [];
    return l.length === 1 ? l[0] : null;
  };

  // Une adresse du site (src, href, chaîne « /api/… ») : depuis le dossier du fichier, puis les racines web.
  const resoudreWeb = (ref, dossier) => {
    const c = ref.split(/[?#]/)[0];
    if (!c || c.startsWith('#') || /^[a-z][\w+.-]*:/i.test(ref)) return null;
    const cibles = c.startsWith('/') ? RACINES_WEB.map((r) => r + c.slice(1)) : [dossier + c, ...RACINES_WEB.map((r) => r + c)];
    for (const x of cibles) { const r = chercher(normaliser(x)); if (r) return r; }
    return null;
  };

  // Le script ou la feuille de style d'une balise. Un serveur peut servir un dossier que RACINES_WEB ignore :
  // une adresse absolue qui n'y mène nulle part désigne alors le fichier dont le chemin finit par elle en
  // entier. Plusieurs : celui qui partage le plus de dossiers avec la page ; à égalité, aucun. Réservé aux
  // balises, qui nomment un fichier : une chaîne quelconque (« /api/x ») donnerait de faux liens.
  const memoFins = new Map();
  const finissantPar = (c) => {
    let l = memoFins.get(c);
    if (!l) memoFins.set(c, l = (parBase.get(c.slice(c.lastIndexOf('/') + 1)) || []).filter((r) => r.chemin.toLowerCase().endsWith('/' + c)));
    return l;
  };
  const resoudreBalise = (ref, dossier) => {
    const direct = resoudreWeb(ref, dossier);
    if (direct || !/^\/(?!\/)/.test(ref)) return direct;
    const c = normaliser(ref.split(/[?#]/)[0]);
    const candidats = c ? finissantPar(c.toLowerCase()) : [];
    if (candidats.length < 2) return candidats[0] || null;
    const page = dossier.split('/').slice(0, -1);
    let mieux = -1, choisi = null;
    for (const r of candidats) {
      const d = r.chemin.split('/').slice(0, -1);
      let k = 0;
      while (k < page.length && k < d.length && page[k] === d[k]) k++;
      if (k > mieux) { mieux = k; choisi = r; } else if (k === mieux) choisi = null;
    }
    return choisi;
  };

  // Un serveur placé au cœur de la ville est rangé dans « interface » : son rôle dit sa vraie couche.
  const coucheDe = (r) => r.role?.layer ?? r.layer;
  // Routes déclarées par les fichiers serveur et données, indexées par leur premier tronçon. Un test qui monte un faux
  // serveur ne répond à aucune page.
  appliquerMontages(recs, dossierDe, resoudrePy, resoudreJs);
  monterRoutesPhp(recs);
  const indexRoutes = new Map();
  const sansPrefixe = [];
  for (const r of recs) {
    if ((coucheDe(r) !== 'server' && coucheDe(r) !== 'data') || r.kind === 'test') continue;
    for (const c of r.e.chemins || []) {
      const segs = segments(c);
      const fichier = r.e.routeFichier?.adresse === c;
      if (!segs.length && (!fichier || c !== '/')) continue;
      const route = { segs, rec: r, obligatoire: fichier && r.e.routeFichier.obligatoire };
      if (fichier && (PARAMETRE.test(segs[0]) || segs[0] === '*')) sansPrefixe.push(route);
      else {
        if (!indexRoutes.has(segs[0])) indexRoutes.set(segs[0], []);
        indexRoutes.get(segs[0]).push(route);
      }
    }
  }
  // La route qui répond à cette adresse : mêmes tronçons, un paramètre pouvant en tenir lieu.
  const routePour = (url) => {
    // Un joker à la racine ne doit pas capter les liens vers un autre site.
    if (/^(?:\/\/|[\w+.-]+:)/.test(url)) return null;
    const segs = segments(url);
    if (!segs.length && !/^\/(?:[?#]|$)/.test(url)) return null;
    let trouve = null, meilleur = Infinity;
    for (const routes of [indexRoutes.get(segs[0]) || [], sansPrefixe]) for (const r of routes) {
      const fin = r.segs[r.segs.length - 1] === '*', n = r.segs.length - (fin ? 1 : 0);
      if (fin ? segs.length < n + (r.obligatoire ? 1 : 0) : segs.length !== n) continue;
      // Une route fixe prime sur un paramètre, puis sur un joker (le plus précis d'abord).
      let ok = true, score = fin ? segs.length + 1 + (segs.length - n) : 0;
      for (let i = 0; i < n; i++) {
        if (PARAMETRE.test(r.segs[i])) score++;
        else if (r.segs[i] !== segs[i]) { ok = false; break; }
      }
      if (ok && score < meilleur) { trouve = r.rec; meilleur = score; }
    }
    return trouve;
  };

  const paires = new Map();
  const gabarit = indexGabarits(recs, parChemin);
  const ajouter = (a, b, kind, poids = 1, differe = false) => {
    if (!a || !b || a === b) return;
    const cle = a.n < b.n ? a.n + '-' + b.n : b.n + '-' + a.n;
    let l = paires.get(cle);
    if (!l) paires.set(cle, l = { de: a, vers: b, kind, refs: poids, deps: new Map(), incluent: new Set() });
    else { l.refs += poids; if (NATURES.indexOf(kind) < NATURES.indexOf(l.kind)) { l.kind = kind; l.de = a; l.vers = b; } }
    if (kind === 'include') l.incluent.add(a);
    // Par sens : un seul import exécuté au chargement suffit pour que la dépendance le soit.
    if ((kind === 'import' || kind === 'include') && l.deps.get(a) !== 'load') l.deps.set(a, differe ? 'deferred' : 'load');
  };
  // « import { type A } » charge le fichier sous « verbatimModuleSyntax » : le tsconfig le plus proche décide.
  const estVerbatim = (dossier) => {
    let proche = null;
    for (const d of verbatim.keys()) if (dossier.startsWith(d) && (proche === null || d.length > proche.length)) proche = d;
    return proche !== null && verbatim.get(proche);
  };
  const table = (nom) => parTable.get(nom.toLowerCase());
  const pagesParScript = new Map();
  const fichierDemande = (r, u) => {
    if (!/\.(?:php|phtml)$/i.test(u)) return null;
    const page = r.langue === 'html' || r.langue === 'php';
    const bases = u.startsWith('/') ? RACINES_WEB : page ? [dossierDe(r.chemin)]
      : [...(pagesParScript.get(r) || []), ...RACINES_WEB];
    let cible = null;
    for (const base of bases) {
      const f = parChemin.get(normaliser(base + u));
      if (f?.langue !== 'php' || f.kind === 'test') continue;
      if (cible && cible !== f) return null;
      cible = f;
    }
    return cible;
  };

  for (const r of recs) {
    const e = r.e, dossier = dossierDe(r.chemin), differes = new Set((r.langue === 'php' ? e.jsEnLigne : e)?.differes);
    for (const nom of e.gabarits || []) ajouter(r, gabarit(r, nom), 'include');
    if (e.typesUnParUn && estVerbatim(dossier)) for (const s of e.typesUnParUn) differes.delete(s);
    // Une page charge ses scripts et ses feuilles de style, en PHP comme en HTML statique.
    if (r.langue === 'php' || r.langue === 'html') {
      for (const s of e.scripts || []) {
        const script = resoudreBalise(s, dossier);
        ajouter(r, script, 'include');
        if (!script) continue;
        if (!pagesParScript.has(script)) pagesParScript.set(script, new Set());
        pagesParScript.get(script).add(dossier);
      }
      for (const s of e.styles || []) ajouter(r, resoudreBalise(s, dossier), 'include');
      const js = r.langue === 'php' ? e.jsEnLigne : e;
      for (const s of js?.imports || []) {
        const cible = s.startsWith('/') ? resoudreWeb(s, dossier) : resoudreJs(s, dossier);
        ajouter(r, cible, 'import', js.noms?.[s] || 1, differes.has(s));
      }
    }
    if (r.langue === 'php') {
      for (const inc of e.includes || []) ajouter(r, resoudreInclude(inc, dossier), 'include');
      // Une classe employée : son alias d'importation, sinon son nom depuis l'espace de noms courant.
      for (const n of e.utilise || []) {
        const k = n.toLowerCase().replace(/\\+$/, ''), court = dernier(k);
        const fqn = e.alias?.[k] ?? (k.includes('\\') ? (k.startsWith('\\') ? k.slice(1) : (e.ns ? e.ns.toLowerCase() + '\\' + k : null)) : null);
        const candidats = parNom.get(court) || [];
        ajouter(r, (fqn && parFqn.get(fqn)) || (candidats.length === 1 ? candidats[0] : null), 'import');
      }
      for (const n of e.appels || []) ajouter(r, parDef.get(n), 'call');
    } else if (r.langue === 'py') {
      for (const s of e.imports || []) {
        for (const [cible, poids] of resoudrePy(s, dossier)) ajouter(r, cible, 'import', poids, differes.has(s));
      }
      for (const s of e.designes || []) ajouter(r, designe(s, dossier, true), 'path');
    } else if (r.langue === 'css') {
      for (const s of e.imports || []) ajouter(r, resoudreStyle(s, r.chemin), 'import');
    } else if (r.langue !== 'html' && r.langue !== 'sql' && !LANGAGES.has(r.langue)) {
      for (const s of e.imports || []) ajouter(r, resoudreJs(s, dossier), 'import', e.noms?.[s] || 1, differes.has(s));
      // Un fichier désigné par son chemin (page servie, script lancé, code relu par un test) : le chemin exact, sans
      // extension devinée. Ce n'est pas un import : ces liens restent hors des boucles (viewer/boucles.js).
      for (const s of e.designes || []) ajouter(r, designe(s, dossier), 'path');
      // Un chemin écrit depuis la racine du projet. Un test qui relit un source ou un réglage qui liste des fichiers n'en
      // dépendent pas : 298 des 424 paires relevées sur un gros projet venaient de ses tests (mesuré le 25/12/2026).
      if (r.kind !== 'test' && !CONFIG_JS.test(r.chemin)) for (const s of e.depuisRacine || []) ajouter(r, parChemin.get(s), 'path');
    }
    // Les blocs <style> d'un composant .vue ou .svelte.
    for (const s of e.feuilles || []) ajouter(r, resoudreStyle(s, r.chemin), 'import');
    for (const c of e.citations || []) ajouter(r, table(c[0]), 'sql');
  }
  // Toutes les pages qui chargent un script sont maintenant connues, quel que soit l'ordre des fichiers.
  for (const r of recs) {
    const e = r.e, dossier = dossierDe(r.chemin);
    const demandes = e.demandes && new Set(e.demandes);
    // Un fragment PHP peut contenir un script ou un formulaire sans être classé comme page.
    const ecran = coucheDe(r) === 'interface' || coucheDe(r) === 'front';
    if (ecran) {
      for (const u of (e.urls || []).concat(e.liens || [])) {
        if (demandes?.has(u)) continue;
        const cible = routePour(u) || resoudreWeb(u, dossier);
        if (cible && cible.layer !== 'front') ajouter(r, cible, 'http');
      }
    }
    // Aucun ajout d'extension : « /etat » ne doit pas désigner un fichier etat.js.
    if (demandes && (ecran || r.langue === 'php' || pagesParScript.has(r))) {
      for (const u of demandes) ajouter(r, routePour(u) || fichierDemande(r, u), 'http');
    }
  }
  // Les langages de langages/ relient eux-mêmes leurs fichiers, au besoin vers ceux d'une autre langue.
  for (const l of LANGAGES.values()) {
    const siens = recs.filter((r) => r.langue === l.langue);
    if (siens.length) l.relier(siens, ajouter, { racine, tous: recs });
  }
  for (const t of tables) for (const [de, vers] of t.fks || []) ajouter(table(de), table(vers), 'fk');

  // Tous les liens partent dans le modèle : le plafond ne porte que sur le dessin (viewer/plafond.js).
  const liens = [...paires.values()];
  liens.sort((a, b) => a.de.n - b.de.n || a.vers.n - b.vers.n);
  return { liens: liens.map((l) => ({ from: 'e' + l.de.n, to: 'e' + l.vers.n, kind: l.kind, refs: l.refs, ...(l.deps.get(l.de) === 'deferred' && { deferred: true }), ...(l.deps.has(l.vers) && { back: l.deps.get(l.vers), ...(l.kind === 'include' && !l.incluent.has(l.vers) && { backKind: 'import' }) }) })) };
}
