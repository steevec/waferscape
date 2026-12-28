// Waferscape — C#.
//
// Un « using » cite un espace de noms, jamais un fichier : ce qui relie deux fichiers C#, c'est un type
// déclaré dans l'un et employé dans l'autre. Chaque nom en majuscule est donc relevé là où la grammaire
// attend un type (déclaration, « new », classe mère, argument générique, attribut, conversion) ou devant
// un point (« Reglages.Volume »), puis cherché parmi les types que le fichier peut voir : son espace de
// noms, ceux qui le contiennent et ceux de ses « using ». Pas de lien si le nom reste ambigu.
//
// Les fichiers C# n'ont pas d'ordre de chargement : deux classes qui se citent sont chose courante. Seuls l'héritage, une
// interface comprise, et les morceaux d'une même classe font un lien fort ; le simple emploi d'un type est `deferred`
// (liens.js), comme un « import type ». Sans cela, un projet Unity de 1 700 fichiers montrait une boucle de 407 (25/12/2026).
//
// Non suivis : méthodes d'extension, réflexion, membres venus de « using static », types imbriqués
// (l'emploi de « Externe.Interne » mène à Externe), schéma d'Entity Framework, références posées dans
// un éditeur (scènes et prefabs d'Unity, XAML).
//
// Les écrans Razor (.razor, .cshtml) sont lus ici aussi : razor.js en tire le C#, le reste est commun.

import { Masque, apparier, compter, compterLignes, dansPlages, profondeurs, sqlDesChaines } from '../texte.js';
import { classerRazor, completer, formeRazor, rattacher, relierEcrans, traduire } from './razor.js';

// ---- Masquage ---------------------------------------------------------------------

const SPECIAUX = /["'/#$@]/g, SPECIAUX_TROU = /["'/#$@{}]/g, LITTERAL = /["\\{\n]/g;
const OUVERTURE = /(\$*)(@?)(\$?)("+)/y, CARACTERE = /'(?:\\[^\n]{1,9}?|[^'\\\n])'/y;

// Masque commentaires, directives (« #region ») et chaînes : simples, verbatim (@"…"), brutes ("""…""") et
// interpolées ($"…{x}…"), dont le code entre accolades reste lisible, accolades comprises. Les chaînes
// ouvertes sont empilées, sans récursion : un fichier mal formé peut en imbriquer des milliers.
// Avec `de`, ne lit que la chaîne qui commence là : `m` en est le masque et `fin` l'indice qui la suit.
function masquer(t, de = -1) {
  const M = new Masque(t), chaines = [], pile = [], seule = de >= 0;
  let i = seule ? de : 0, litteral = false;   // litteral : on lit le texte de la chaîne en haut de pile, pas du code
  if (seule) M.debut = de;
  while (i < t.length) {
    const c = pile[pile.length - 1];
    if (seule && !c && i > de) break;
    if (litteral) {
      // `k` : la fin de ce morceau ; `saut` : les signes qui le ferment (guillemets, accolades d'un trou).
      let k = i, saut = 0, trou = false;
      for (;;) {
        LITTERAL.lastIndex = k;
        k = LITTERAL.exec(t)?.index ?? t.length;
        if (k === t.length) break;
        const s = t[k];
        // Une chaîne simple non fermée s'arrête en fin de ligne.
        if (s === '\n') { if (c.brute || c.verbatim) { k++; continue; } break; }
        if (s === '\\') { k = Math.min(t.length, k + (c.brute || c.verbatim ? 1 : 2)); continue; }
        let n = 1;
        if (s === '{' || c.brute || c.verbatim) while (t[k + n] === s) n++;
        if (s === '"') {
          saut = c.brute ? (n >= c.brute ? c.brute : 0) : c.verbatim ? n % 2 : 1;   // verbatim : "" est un guillemet
        } else if (c.dollars && (c.brute ? n >= c.dollars : n % 2)) { saut = c.brute ? c.dollars : 1; trou = true; }
        k += n - saut;
        if (saut) break;
      }
      c.valeur.push(t.slice(i, k));
      const fin = k + saut;
      M.blanc(i, trou ? fin - 1 : fin);
      i = fin; litteral = false;
      if (trou) c.prof = 0; else { pile.pop(); chaines.push(c.valeur.join('\u0000')); }
      continue;
    }
    const cherche = c ? SPECIAUX_TROU : SPECIAUX;
    cherche.lastIndex = i;
    i = cherche.exec(t)?.index ?? t.length;
    if (i === t.length) break;
    const s = t[i];
    if (s === '{') { c.prof++; i++; continue; }
    if (s === '}') {
      if (c.prof-- > 0) { i++; continue; }
      let n = 1;
      while (n < (c.brute ? c.dollars : 1) && t[i + n] === '}') n++;
      M.blanc(i + 1, i + n); i += n; litteral = true;
      continue;
    }
    if (s === '/') {
      const deux = t[i + 1];
      if (deux !== '/' && deux !== '*') { i++; continue; }
      const f = deux === '/' ? t.indexOf('\n', i) : t.indexOf('*/', i + 2), fin = f < 0 ? t.length : deux === '/' ? f : f + 2;
      M.blanc(i, fin); i = fin; continue;
    }
    if (s === '#') { const f = t.indexOf('\n', i), fin = f < 0 ? t.length : f; M.blanc(i, fin); i = fin; continue; }
    if (s === "'") {
      CARACTERE.lastIndex = i;
      const r = CARACTERE.exec(t);
      if (r) { M.blanc(i, i + r[0].length); i += r[0].length; } else i++;
      continue;
    }
    OUVERTURE.lastIndex = i;
    const r = OUVERTURE.exec(t);
    if (!r) { while (t[i] === '$' || t[i] === '@') i++; continue; }
    const verbatim = !!r[2], brute = !verbatim && r[4].length >= 3 ? r[4].length : 0, avant = r[0].length - r[4].length;
    const fin = i + avant + (brute || 1);
    M.blanc(i, fin); i = fin; litteral = true;
    pile.push({ verbatim, brute, dollars: r[1].length + r[3].length, prof: 0, valeur: [] });
  }
  // Le dernier morceau masqué finit la chaîne : `texte()` y ajouterait tout le reste du fichier.
  return { m: seule && i < t.length ? M.morceaux.join('') : M.texte(), chaines, fin: i };
}

// ---- Relevé -----------------------------------------------------------------------

const mots = (liste) => new Set(liste.split(' '));
// Ce qui peut précéder un nom sans être son type : après tout autre mot (« Joueur Cible », « void Lancer »),
// le nom est celui d'un membre ou d'une variable.
const PAS_UN_TYPE = mots('return new else throw await in is as not and or case out ref do yield select when where from let on equals by orderby using namespace class struct interface enum record public private protected internal static readonly const override virtual abstract sealed async extern partial event delegate unsafe volatile fixed implicit explicit operator params this goto typeof get set lock base checked unchecked required file global with switch into join group ascending descending scoped init add remove if while for foreach');
// Un nom suivi d'un de ces mots n'est pas le type d'une déclaration (« Tir when », « Liste where »).
const PAS_UN_NOM = mots('is as in and or when switch with where select from orderby on equals join let group into ascending descending');
// « is X », « as X », « new X » : la grammaire y attend un type.
const AVANT_TYPE = mots('new is as not');
const OPERATEUR_TYPE = mots('typeof nameof default sizeof catch');
const AVANT_CONVERSION = mots('return await case in throw yield else');

const DEBUT = 'A-Z\\u00aa-\\u1fff\\u2c00-\\ud7ff', LETTRE = '\\w\\u00aa-\\u1fff\\u2c00-\\ud7ff';
const NOM = `[A-Za-z_\\u00aa-\\u1fff\\u2c00-\\ud7ff][${LETTRE}]*`;
const CHAINE = new RegExp(`(?<![${LETTRE}])[${DEBUT}][${LETTRE}]*(?:\\.[A-Za-z_][${LETTRE}]*)*`, 'g');
const ESPACE = new RegExp(`(?<![${LETTRE}.@])namespace\\s+(${NOM}(?:\\s*\\.\\s*${NOM})*)\\s*([;{])`, 'g');
const TYPE = new RegExp(`(?<![${LETTRE}.@])(partial\\s+)?(?:class|struct|interface|enum|record(?:\\s+(?:class|struct))?)\\s+@?((?!where\\b|class\\b|struct\\b)${NOM})(?=\\s*(?:[<({:;]|where\\b))`, 'g');
const DELEGUE = new RegExp(`(?<![${LETTRE}.@])delegate\\s+[^;{}()=]{1,200}?[\\s>\\]?](${NOM})\\s*(?:<[^<>(){};]{0,200}>\\s*)?\\(`, 'g');
const UNE_CONTRAINTE = new RegExp(`\\bwhere\\s+[${LETTRE}]+\\s*:`);
const USING = new RegExp(`(?<![${LETTRE}.@])(global\\s+)?using\\s+(static\\s+)?(?:(${NOM})\\s*=\\s*)?(?:global::)?(${NOM}(?:\\s*\\.\\s*${NOM})*)[^;(){}=]{0,300};`, 'g');
const estLettre = new RegExp(`[${LETTRE}]`);
const SUITE_TYPE = new RegExp(`\\??(?:\\s*\\[[\\s,]*\\])*\\??\\s*([${LETTRE}]*)`, 'y');
const CONTRAINTE = new RegExp(`\\bwhere\\s+[${LETTRE}]+\\s*:[^;{}():]*$`);

const BRANCHEMENTS = /\b(?:if|for|foreach|while|case|catch|when)\b|&&|\|\||\?\?|\s\?(?=\s)/g;
const RESEAU = /\bnew\s+(?:HttpClient|SmtpClient|TcpClient|UdpClient|ClientWebSocket)\b|\bUnityWebRequest\w*\s*\.\s*(?:Get|Post|Put|Delete|Head)\w*\s*\(|\bWebRequest\s*\.\s*Create\w*\s*\(/g;
const APPEL_HTTP = /\.\s*(?:Get|Post|Put|Delete|Patch|Send)(?:String|Stream|ByteArray|FromJson|AsJson)?Async\s*[<(]/g;
const TESTS = /\[\s*(?:Test|TestCase|TestCaseSource|UnityTest|Fact|Theory|TestMethod|DataTestMethod)\s*(?=[(\],])/g;
const ACTIONS_HTTP = /\[\s*Http(?:Get|Post|Put|Delete|Patch|Head|Options)\s*(?=[(\],])/g;
const ROUTE_DIRECTE = /(?<![\w.])(\w+)\s*\.\s*Map(?:Get|Post|Put|Delete|Patch)\s*\(\s*/g;

// Listes d'arguments génériques : { fin: Map « < » -> « > », ferme: les « > », plages }. Un « < » de comparaison est écarté
// dès qu'un signe qu'aucun type ne contient paraît avant son « > ».
function generiques(m) {
  const fin = new Map(), ferme = new Set(), plages = [];
  let pile = [];
  for (const r of m.matchAll(/[<>()[\]{};=+\-*/%&|!^~]|(?<![\w.])\d/g)) {
    const i = r.index, c = r[0];
    if (c === '<') { if (i && /[^\s<>=]/.test(m[i - 1]) && m[i + 1] !== '=' && m[i + 1] !== '<') pile.push(i); else pile = []; }
    else if (c === '(' || c === '[') { if (pile.length) pile.push(i); }
    else if (c === ')' || c === ']') { if (pile.length && m[pile[pile.length - 1]] === (c === ')' ? '(' : '[')) pile.pop(); else pile = []; }
    else if (c === '>' && pile.length && m[pile[pile.length - 1]] === '<') { const o = pile.pop(); fin.set(o, i); ferme.add(i); plages.push([o, i]); }
    else pile = [];
  }
  plages.sort((a, b) => a[0] - b[0]);
  return { fin, ferme, plages };
}

// Ce qui suit « : » dans l'en-tête d'un type, hors parenthèses : classes mères, interfaces et contraintes.
function plagesMeres(m, types, generique) {
  const plages = [];
  const signes = /[:(){;<]|=>/g;
  for (let n = 0; n < types.length; n++) {
    // Un en-tête s'arrête au plus tard au type suivant : chaque caractère n'est lu qu'une fois.
    const { fin } = types[n], morceau = m.slice(fin, types[n + 1]?.fin);
    let prof = 0, debut = -1, r;
    signes.lastIndex = 0;
    while ((r = signes.exec(morceau))) {
      const c = r[0], i = fin + r.index;
      if (c === '<') { const f = generique.fin.get(i); if (f) signes.lastIndex = f - fin; }
      else if (c === '(') { if (!prof++ && debut >= 0) { plages.push([debut, i]); debut = -1; } }
      else if (c === ')') { if (!--prof && plages.length && debut < 0 && plages[plages.length - 1][0] > fin) debut = i; }
      else if (prof > 0) { if (c === ';') break; }
      else if (c === ':') { if (debut < 0) debut = i; }
      else break;
    }
    if (debut >= 0) plages.push([debut, fin + (r?.index ?? morceau.length)]);
  }
  return plages.sort((a, b) => a[0] - b[0]);
}

// Ce que ces plages contiennent de contraintes (« where T : Forme, IPose ») : des types employés, pas des classes mères.
function plagesContraintes(m, meres) {
  const plages = [];
  for (const [debut, fin] of meres) {
    const k = CONTRAINTE.test(m.slice(Math.max(0, debut - 80), debut + 1)) ? 0 : m.slice(debut, fin).search(UNE_CONTRAINTE);
    if (k >= 0) plages.push([debut + k, fin]);
  }
  return plages;
}

// Espaces de noms du fichier et types qu'il déclare : { espaces, types: [{ nom, fin, partiel, espace }] },
// `espace` valant null pour un type imbriqué dans un autre.
function declarations(m) {
  const prof = profondeurs(m), espaces = new Set(), types = [], ouverts = [];
  let unique = '', blocs = [...m.matchAll(ESPACE)], k = 0;
  let paires = null;
  const trouves = [
    ...[...m.matchAll(TYPE)].map((r) => ({ index: r.index, fin: r.index + r[0].length, nom: r[2], partiel: !!r[1] })),
    ...[...m.matchAll(DELEGUE)].map((r) => ({ index: r.index, fin: r.index + r[0].length - 1, nom: r[1], partiel: false, delegue: true })),
  ].sort((a, b) => a.index - b.index);
  const entrer = (jusque) => {
    for (; k < blocs.length && blocs[k].index < jusque; k++) {
      const r = blocs[k], nom = r[1].replace(/\s+/g, '');
      if (r[2] === ';') { unique = nom; espaces.add(nom); continue; }
      const o = r.index + r[0].length - 1;
      paires ??= apparier(m, 123, 125);
      while (ouverts.length && ouverts[ouverts.length - 1].fin < r.index) ouverts.pop();
      const parent = ouverts.length ? ouverts[ouverts.length - 1].nom : unique, complet = !parent ? nom : ouverts.length < 50 ? parent + '.' + nom : parent;   // borne : un fichier mal formé en empile des milliers
      ouverts.push({ nom: complet, fin: paires[o] < 0 ? m.length : paires[o] });
      espaces.add(complet);
    }
  };
  for (const { index, ...type } of trouves) {
    entrer(index);
    while (ouverts.length && ouverts[ouverts.length - 1].fin < index) ouverts.pop();
    types.push({ ...type, espace: prof[index] === ouverts.length ? (ouverts.length ? ouverts[ouverts.length - 1].nom : unique) : null });
  }
  entrer(Infinity);
  return { espaces: [...espaces], types };
}

function extraire(t, chemin = '', signaler) {
  if (formeRazor(chemin)) {
    // Razor produit une classe synthétique : ses positions ne sont pas celles de la page.
    const { m, chaines, infos } = traduire(t, chemin, masquer);
    return completer({ ...relever(m, m, chaines), lignes: compterLignes(t) }, chemin, infos);
  }
  const { m, chaines } = masquer(t);
  return relever(m, t, chaines, signaler);
}

// Ce que montre un texte C# : `m` son masque, `t` le texte d'origine, `chaines` le contenu de ses chaînes.
function relever(m, t, chaines, signaler) {
  const { espaces, types } = declarations(m);
  if (signaler) for (const type of types) if (!type.delegue) signaler(type.nom, type.fin - type.nom.length, 'type');
  const e = { lang: 'cs', lignes: compterLignes(t), classes: 0 };

  // Les « using » : espaces de noms ouverts, alias, types nommés en entier. Ils sont ensuite sautés.
  const ouverts = new Set(), globaux = new Set(), alias = {}, entiers = new Set(), entetes = [];
  for (const r of m.matchAll(USING)) {
    const nom = r[4].replace(/\s+/g, '');
    // (« using var f = … ; » est une déclaration : son « = » l'écarte du motif.)
    entetes.push([r.index, r.index + r[0].length]);
    if (r[2]) entiers.add(nom);
    else if (r[3]) alias[r[3]] = nom;
    else (r[1] ? globaux : ouverts).add(nom);
  }
  for (const r of m.matchAll(ESPACE)) entetes.push([r.index, r.index + r[0].length - 1]);
  entetes.sort((a, b) => a[0] - b[0]);

  const generique = generiques(m), meres = plagesMeres(m, types, generique);
  const dansGenerique = dansPlages(generique.plages), dansMeres = dansPlages(meres), dansEntete = dansPlages(entetes);
  const dansContrainte = dansPlages(plagesContraintes(m, meres));
  // surs : noms là où la grammaire attend un type ; possibles : noms devant un point, qui peuvent aussi
  // être un membre ; membres : ce que le fichier déclare lui-même sous un nom en majuscule.
  const surs = new Set(), possibles = new Set(), membres = new Set(), attributs = new Set(), bases = new Set();
  let methodes = 0;
  for (const r of m.matchAll(CHAINE)) {
    const i = r.index, nom = r[0], fin = i + nom.length;
    let a = i - 1;
    while (a >= 0 && m.charCodeAt(a) <= 32) a--;
    const p = a < 0 ? '' : m[a];
    const enGenerique = dansGenerique(i), enMere = dansMeres(i);
    if (dansEntete(i + 1) || p === '.' && m[a - 1] !== '.') continue;
    let mot = '';
    if (p && estLettre.test(p)) { let d = a; while (d > 0 && estLettre.test(m[d - 1])) d--; mot = m.slice(d, a + 1); }

    // Ce qui suit : arguments génériques, « ? », « [] », puis un nom.
    const chevron = generique.fin.get(fin), apres = chevron === undefined ? fin : chevron + 1;
    SUITE_TYPE.lastIndex = apres;
    const suite = SUITE_TYPE.exec(m), suivant = suite[1];
    let b = apres;
    while (b < m.length && m.charCodeAt(b) <= 32) b++;
    const n = m[b] ?? '';
    const typeAvant = mot ? !PAS_UN_TYPE.has(mot) && !/^\d/.test(mot)
      : p === '>' ? generique.ferme.has(a)
        : p === ']' ? /[[,]/.test(m[a - 1]) : p === '?' ? a === i - 2 && estLettre.test(m[a - 1]) : false;

    if (typeAvant && !nom.includes('.')) {
      membres.add(nom);
      if (n === '(') { methodes++; signaler?.(nom, i, types.length ? 'methode' : 'fonction'); }
      continue;
    }
    if (suivant && !PAS_UN_NOM.has(suivant) && !/^\d/.test(suivant)) { surs.add(nom); continue; }
    if (enMere && !mot && (p === ':' || p === ',')) { surs.add(nom); if (!dansContrainte(i)) bases.add(nom); continue; }
    if (mot ? AVANT_TYPE.has(mot) : enGenerique && (p === '<' || p === ',' || p === '(')) { surs.add(nom); continue; }
    if (p === ':' && CONTRAINTE.test(m.slice(Math.max(0, a - 80), a + 1))) { surs.add(nom); continue; }
    if (p === '(') {
      let d = a - 1;
      while (d >= 0 && m.charCodeAt(d) <= 32) d--;
      let avant = '';
      const f = d;
      while (d >= 0 && estLettre.test(m[d])) d--;
      avant = m.slice(d + 1, f + 1);
      if (OPERATEUR_TYPE.has(avant)) { surs.add(nom); continue; }
      // « (Forme)objet » : une conversion, si rien n'est appelé et qu'un nom ou une parenthèse suit.
      if (n === ')' && (!avant || AVANT_CONVERSION.has(avant)) && !/[)\]>]/.test(m[f] ?? '')) {
        let s = b + 1;
        while (s < m.length && m.charCodeAt(s) <= 32) s++;
        if (s < m.length && (m[s] === '(' || estLettre.test(m[s])) && !PAS_UN_NOM.has(/^\w*/.exec(m.slice(s, s + 12))[0])) { surs.add(nom); continue; }
      }
    }
    if (p === '[' && (n === ']' || n === '(' || n === ',')) {
      let d = a - 1;
      while (d >= 0 && m.charCodeAt(d) <= 32) d--;
      if (d < 0 || '{};'.includes(m[d]) || (m[d] === ']' && d < a - 1)) { attributs.add(nom); continue; }
    }
    if (nom.includes('.') || (chevron !== undefined && n === '.')) possibles.add(nom);
  }

  const locaux = new Set(types.map((x) => x.nom));
  const premier = (n) => { const k = n.indexOf('.'); return k < 0 ? n : n.slice(0, k); };
  const emploie = [...new Set([...surs, ...[...possibles].filter((n) => !membres.has(premier(n)))])].filter((n) => !locaux.has(premier(n)));

  e.classes = types.filter((x) => !x.delegue).length;
  // Sans aucun type, un fichier est une suite d'instructions (Program.cs) : ses méthodes sont des fonctions.
  if (e.classes) e.methodes = methodes; else e.fonctions = methodes;
  const declare = types.filter((x) => x.espace !== null).map((x) => [x.espace, x.nom, x.partiel ? 1 : 0]);
  if (declare.length) e.declare = declare;
  if (espaces.length) e.espaces = espaces;
  if (ouverts.size) e.ouverts = [...ouverts];
  if (globaux.size) e.globaux = [...globaux];
  if (entiers.size) e.entiers = [...entiers];
  if (Object.keys(alias).length) e.alias = alias;
  if (emploie.length) e.emploie = emploie;
  if (attributs.size) e.attributs = [...attributs];
  if (bases.size) e.bases = [...bases];

  e.tests = compterTests(m);
  e.branchements = compter(BRANCHEMENTS, m);
  e.externes = compter(RESEAU, m) + (/\bHttpClient\b/.test(m) ? compter(APPEL_HTTP, m) : 0);
  const routes = releverRoutes(m, t);
  if (routes.total) { e.routes = routes.total; if (routes.chemins.length) e.chemins = routes.chemins; }
  Object.assign(e, sqlDesChaines(chaines));
  return e;
}

// Méthodes de test : plusieurs attributs de test à la suite ([TestCase(1)] [TestCase(2)]) n'en font qu'une.
function compterTests(m) {
  let total = 0, jusque = -1, paires = null;
  for (const r of m.matchAll(TESTS)) {
    if (r.index < jusque) continue;
    total++;
    paires ??= apparier(m, 91, 93);
    let k = r.index;
    while (m[k] === '[' && paires[k] >= 0) { k = paires[k] + 1; while (m.charCodeAt(k) <= 32) k++; }
    jusque = k;
  }
  return total;
}

// Actions d'un contrôleur ASP.NET et routes d'une API minimale. Seule l'adresse écrite en entier sur
// l'application elle-même est retenue : ailleurs, elle dépend d'un préfixe qu'on ne suit pas.
function releverRoutes(m, t) {
  let total = compter(ACTIONS_HTTP, m);
  const chemins = new Set(), adresse = /"(\/[^"\\\n{}]*(?:\{[^"\\\n{}]*\}[^"\\\n{}]*)*)"/y;
  for (const r of m.matchAll(ROUTE_DIRECTE)) {
    total++;
    // Le masque a la longueur du texte : l'argument s'y lit à la même place.
    adresse.lastIndex = m.indexOf('(', r.index) + 1;
    while (t.charCodeAt(adresse.lastIndex) <= 32) adresse.lastIndex++;
    const a = r[1] === 'app' && adresse.exec(t);
    if (a) chemins.add(a[1]);
  }
  return { total, chemins: [...chemins] };
}

// ---- Classement -------------------------------------------------------------------

// Une classe est au serveur tant que rien ne dit le contraire : un dossier d'interface ou de données,
// la classe mère d'un écran, d'un contexte de données ou d'un contrôleur.
const DOSSIERS_FRONT = mots('ui view views page pages widget widgets viewmodel viewmodels');
const DOSSIERS_DONNEES = mots('data model models entity entities database db dao repository repositories persistence migrations');
const DOSSIERS_SERVEUR = mots('controller controllers service services server api editor');
const TESTS_DOSSIER = /(?:^|[._-])(?:unit|integration|functional|e2e)?tests?$/;
const COMPORTEMENTS = mots('MonoBehaviour NetworkBehaviour Editor EditorWindow');
const ECRANS = mots('Window UserControl Page ContentPage ContentView ComponentBase PageModel ViewComponent Form');
const DONNEES = mots('DbContext IdentityDbContext ScriptableObject Migration');
const CONTROLEURS = mots('Controller ControllerBase ODataController ApiController');

function classer({ nom, base, dossiers }, e) {
  if (e.tests || dossiers.some((d) => TESTS_DOSSIER.test(d)) || /[a-z\d]Tests\.cs$/.test(nom)) return { layer: 'server', kind: 'test' };
  if (e.razor) return classerRazor(base, dossiers, e);
  const bases = (e.bases || []).map((b) => b.slice(b.lastIndexOf('.') + 1)), une = (ensemble) => bases.some((b) => ensemble.has(b));
  if (e.routes || une(CONTROLEURS)) return { layer: 'server', kind: 'routes' };
  let role = '';
  for (let i = dossiers.length - 1; i >= 0 && !role; i--) {
    const d = dossiers[i];
    role = DOSSIERS_FRONT.has(d) ? 'front' : DOSSIERS_DONNEES.has(d) ? 'data' : DOSSIERS_SERVEUR.has(d) ? 'server' : '';
  }
  if (une(DONNEES) || e.sql >= 2) return { layer: 'data', kind: 'model' };
  if (une(ECRANS) || /\.(?:xaml|razor|cshtml)$/i.test(base) || (role === 'front' && e.classes)) return { layer: 'front', kind: 'component' };
  if (role === 'data' && !une(COMPORTEMENTS)) return { layer: 'data', kind: 'model' };
  return { layer: 'server', kind: e.classes || e.declare ? 'class' : 'functions' };
}

// ---- Liens ------------------------------------------------------------------------

const dossierDe = (chemin) => chemin.slice(0, chemin.lastIndexOf('/') + 1);

function relier(recs, ajouter, { racine, tous }) {
  // Nom complet d'un type -> fichiers qui le déclarent, `partiel` si tous le disent en morceaux.
  const types = new Map();
  const globaux = [], ecrans = rattacher(recs, racine);
  for (const r of recs) {
    // Un composant .razor est une classe partielle, que son fichier .razor.cs complète.
    for (const [espace, nom, partiel] of r.e.nomme ? [[ecrans.get(r).espace, r.e.nomme, 1]] : r.e.declare || []) {
      const cle = espace ? espace + '.' + nom : nom;
      if (!types.has(cle)) types.set(cle, { nom, fichiers: new Set(), partiel: true });
      const t = types.get(cle);
      t.fichiers.add(r); t.partiel &&= !!partiel;
    }
    if (r.e.globaux) globaux.push([dossierDe(r.chemin), r.e.globaux]);
  }
  // Le fichier d'un type : le seul qui le déclare ou, pour une classe partielle, celui qui porte son nom (l'écran d'abord).
  const cibles = new Map();
  for (const [cle, t] of types) {
    let f = [...t.fichiers];
    if (f.length > 1) {
      const nommes = (x) => f.filter((r) => (x === '.razor' ? r.e.nomme : r.chemin.slice(r.chemin.lastIndexOf('/') + 1) === t.nom + x));
      const ecran = t.partiel ? nommes('.razor') : [];
      f = !t.partiel ? [] : ecran.length ? ecran : nommes('.cs');
    }
    cibles.set(cle, f.length === 1 ? f[0] : null);   // null : le type existe, son fichier est incertain
  }

  for (const r of recs) {
    const e = r.e, ecran = ecrans.get(r), siens = ecran ? [ecran.espace] : e.espaces?.length ? e.espaces : [''], parents = new Set(['']);
    for (const s of siens) for (let k = s.lastIndexOf('.'); k > 0; k = s.lastIndexOf('.', k - 1)) parents.add(s.slice(0, k));
    const ouverts = [...(e.ouverts || []), ...(ecran?.ouverts || [])], visibles = new Set([...parents, ...ouverts]);
    // « using Outils; » écrit dans « namespace Jeu » peut désigner Jeu.Outils.
    for (const u of ouverts) for (const s of [...siens, ...parents]) if (s) visibles.add(s + '.' + u);
    for (const [dossier, noms] of globaux) if (r.chemin.startsWith(dossier)) for (const n of noms) visibles.add(n);

    // Rend la clé du type que `nom` désigne parmi ces espaces ; '' si aucun, null si plusieurs.
    const parmi = (nom, espaces) => {
      let trouve = '';
      for (const s of espaces) {
        const cle = s ? s + '.' + nom : nom;
        if (!cibles.has(cle) || cle === trouve) continue;
        if (trouve) return null;
        trouve = cle;
      }
      return trouve;
    };
    // L'espace du fichier l'emporte, puis tout ce qu'il voit, à égalité : deux homonymes, pas de lien.
    const simple = (nom) => parmi(nom, siens) || parmi(nom, visibles);
    const designe = (nom) => {
      const parts = nom.split('.');
      if (e.alias?.[parts[0]]) { const suite = [e.alias[parts[0]], ...parts.slice(1)].join('.'); return complet(suite); }
      const cle = simple(parts[0]);
      return cle || cle === null ? cle : parts.length > 1 ? complet(nom) : '';
    };
    // Un nom écrit avec son espace de noms, entier ou depuis un espace qui contient le fichier.
    const complet = (nom) => {
      const parts = nom.split('.');
      for (let n = 1; n <= parts.length; n++) {
        const cle = parmi(parts.slice(0, n).join('.'), new Set([...siens, ...parents]));
        if (cle || cle === null) return cle;
      }
      return '';
    };
    const vus = new Set(), herites = new Set((e.bases || []).map(designe));
    const lier = (cle, fort = herites.has(cle)) => { if (cle && !vus.has(cle)) { vus.add(cle); ajouter(r, cibles.get(cle), 'import', 1, !fort); } };
    // Un morceau de classe partielle mène au fichier qui porte le nom de la classe, jamais l'inverse. Le code associé
    // d'un écran (X.razor.cs) est déjà relié par lui (relierEcrans) : un second lien, en retour, ferait une boucle.
    for (const [espace, nom] of e.declare || []) {
      const cle = espace ? espace + '.' + nom : nom, porteur = cibles.get(cle);
      if (porteur && porteur !== r && r.chemin.toLowerCase() !== (porteur.chemin + '.cs').toLowerCase()) lier(cle, true);
    }
    for (const n of e.emploie || []) lier(designe(n));
    // [Exemple] désigne ExempleAttribute, à défaut Exemple.
    for (const n of e.attributs || []) lier(designe(n + 'Attribute') || designe(n));
    for (const n of [...(e.entiers || []), ...Object.values(e.alias || {})]) lier(complet(n));
    // Une balise à majuscule peut aussi nommer un paramètre (« <Entete> ») : seul un écran, ou une classe qui a
    // une classe mère, peut être un composant.
    for (const n of e.composants || []) {
      const cle = designe(n), cible = cle && cibles.get(cle);
      if (cible && (cible.e.razor || cible.e.bases)) lier(cle);
    }
  }
  relierEcrans(ecrans, ajouter, tous);
}

export default {
  langue: 'cs',
  extensions: ['cs', 'razor', 'cshtml'],
  extraire,
  classer,
  relier,
  contenants: ['assets', '_project', '_game', '_scripts', 'runtime', 'editor', 'editmode', 'playmode'],
  entrees: ['program.cs'],
  // Sorties du compilateur et des concepteurs d'écrans, paquets qu'Unity recopie.
  genere: (chemin) => /(?:^|\/)(?:obj|Library\/PackageCache)\/|\.(?:g|g\.i|designer|generated)\.cs$/i.test(chemin),
};
