// Waferscape — Razor : les écrans d'ASP.NET et de Blazor (.razor, .cshtml), lus avec C#.
//
// Un écran Razor devient une classe à la compilation : il voit les mêmes types que les fichiers .cs et un
// composant est lui-même un type qu'on emploie. Les deux partagent donc une langue, un relevé et une
// recherche de types (csharp.js). Ce module fait ce qui est propre à Razor : trier le code des balises, puis
// dire à quel espace de noms et à quelles vues un écran se rattache.
//
// `traduire` rend le C# de l'écran, déjà masqué, sous la forme d'une classe : chaque morceau de code est
// suivi d'un « ; », pour que deux voisins (« @Model.Nom @ligne.Prix ») ne se lisent pas comme une déclaration.
//
// Non suivis : tag helpers, composants de vue (<vc:…>), asp-page, asp-controller et asp-action, JavaScript
// des balises <script>.

import fs from 'node:fs';
import path from 'node:path';

const NOM = '[A-Za-z_\\u00aa-\\u1fff\\u2c00-\\ud7ff][\\w\\u00aa-\\u1fff\\u2c00-\\ud7ff]*';
const CODE = /["'\/#$@{}()[\]<;]/g, LITTERAL = /(?:\$+@?|@\$?)?"/y, CARACTERE = /'(?:\\[^\n]{1,9}?|[^'\\\n])'/y;
const MOT = new RegExp(NOM, 'y'), SUITE = new RegExp(`[?!]?\\.${NOM}`, 'y'), ATTENTE = /await\s+/y;
const BALISE = /<(\/?)([A-Za-z][\w.:-]*)/y, ATTRIBUT = /(@?[A-Za-z_][\w.:-]*)\s*=\s*(["'])/y, NOM_ATTRIBUT = /[\w.:-]+/y;
const FIN_SCRIPT = { script: /<\/script/gi, style: /<\/style/gi };
const VIDES = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const INSTRUCTIONS = new Set('if for foreach while do switch try lock using'.split(' '));
const DIRECTIVES = new Set('using inject model inherits implements namespace attribute page layout typeparam addTagHelper removeTagHelper tagHelperPrefix rendermode preservewhitespace'.split(' '));
// Ce qui prolonge une instruction après son accolade fermante.
const PROLONGE = /\s*(?:else|catch|finally)\b/y, PROLONGE_DO = /\s*while\b/y;
// Argument qui nomme une vue : « Layout = "…" », « Html.PartialAsync("…") ».
const AVANT_VUE = /(?:\bLayout\s*=|\b(?:Render)?Partial(?:Async)?\s*\()\s*$/;
// Sans « @ », l'attribut d'un composant n'est du code que s'il en a l'air : une lambda, « new », « Enum.Valeur ».
const VALEUR_CODE = /^\s*(?:new\s|typeof\s*\(|\(?[\w\s,]{0,80}\)?\s*=>|[A-Z]\w*\.[A-Z]\w*\s*$)/;
const GARDES = { a: ['href'], form: ['action'], script: ['src'], link: ['href', 'rel'], partial: ['name'] };
const ADRESSE = /^[.\w/~][\w\-./?=&%:+~]*$/;

// Le fichier de réglages que Razor applique à tout le dossier où il se trouve.
const REGLAGES = { razor: '_Imports.razor', cshtml: '_ViewImports.cshtml' };
export const formeRazor = (chemin) => /\.(razor|cshtml)$/i.exec(chemin)?.[1].toLowerCase() ?? '';

// Rend { m, chaines, infos }. `masquer(t, i)` lit la chaîne C# qui commence en i : { m, chaines, fin }.
// Une pile de cadres, sans récursion : « code » se termine quand ses parenthèses et accolades se referment,
// « balises » (du balisage dans du code) quand son premier élément se referme. Chaque caractère est lu un
// nombre borné de fois, même si rien ne se referme.
export function traduire(t, chemin, masquer) {
  const forme = formeRazor(chemin), nom = chemin.slice(chemin.lastIndexOf('/') + 1).replace(/\.\w+$/, '');
  const sortie = [], chaines = [], usings = [], meres = [], composants = new Set(), vues = new Set(), liens = new Set(), ressources = new Set(), types = new Set();
  const infos = { pages: 0, evenements: 0, espace: '', chemins: new Set() };
  let dernier = ';', i = 0;
  const ecrire = (s) => {
    if (!s) return;
    sortie.push(s);
    for (let k = s.length - 1; k >= 0; k--) if (s.charCodeAt(k) > 32) { dernier = s[k]; return; }
  };
  const nouvelleBalise = (genre, ligne = false) => ({ genre, ligne, niveau: 0, balise: null, guillemet: '' });
  const pile = [nouvelleBalise('page')];

  // Du code pris à part (valeur d'attribut, directive) : ses chaînes et ses commentaires y sont masqués.
  const masque = (s) => { const r = masquer(s); chaines.push(...r.chaines); return r.m; };
  const jusque = (signe, de, long = signe.length) => { const f = t.indexOf(signe, de); return f < 0 ? t.length : f + long; };

  // L'adresse d'une page, écrite en entier (« @page "/panier" ») : sans barre, elle dépend du dossier servi.
  const noterAdresse = (s) => { const r = /^(?:\[\s*Route\s*\(\s*)?"(\/[^"\n]*)"/.exec(s); if (r) infos.chemins.add(r[1]); };
  const directive = (mot, reste) => {
    const s = reste.replace(/;\s*$/, '').trim();
    // Écrit en entier avec un espace en minuscule (« eBoutique.Services.Panier »), un type se confond ailleurs
    // avec un membre (« panier.Lignes ») ; ici, sa place ne laisse pas de doute.
    if (/^(?:inject|model|inherits|implements)$/.test(mot)) { const n = /^[a-z]\w*(?:\.\w+)+/.exec(s); if (n) types.add(n[0]); }
    if (mot === 'using') usings.push(masque(s).trim());
    else if (mot === 'inherits') meres.unshift(masque(s));
    else if (mot === 'implements') meres.push(masque(s));
    else if (mot === 'inject') ecrire(masque(s) + ';');
    else if (mot === 'model') ecrire(masque(s) + ' Model;');
    else if (mot === 'layout') ecrire(`typeof(${masque(s)});`);
    else if (mot === 'namespace') infos.espace = /^[\w.]+/.exec(s)?.[0] || '';
    else if (mot === 'page') { infos.pages++; noterAdresse(s); }
    else if (mot === 'attribute') { if (/^\[\s*Route\b/.test(s)) { infos.pages++; noterAdresse(s); } ecrire(masque(s) + ';'); }
  };
  // Une directive va jusqu'au bout de sa ligne ; « @using (…) » est une instruction.
  const lireDirective = (mot, fin) => {
    if (!DIRECTIVES.has(mot) || !/[ \t\r\n]|^$/.test(t[fin] ?? '') || (mot === 'using' && /^[ \t]*\(/.test(t.slice(fin, fin + 40)))) return false;
    const f = jusque('\n', fin, 0);
    directive(mot, t.slice(fin, f));
    i = f;
    return true;
  };
  // Poursuit « @Modele.Lignes[0].Nom » : membres, puis appel ou indice, dont le cadre reviendra ici.
  const suivre = () => {
    for (;;) {
      SUITE.lastIndex = i;
      const r = SUITE.exec(t);
      if (!r) break;
      ecrire(r[0].replace(/^[?!]/, '')); i += r[0].length;
    }
    if (t[i] === '(' || t[i] === '[') { ecrire(t[i++]); pile.push({ genre: 'code', prof: 1, suite: true }); } else ecrire(';');
  };

  // Un « @ » dans le balisage.
  const transition = () => {
    const c = t[i + 1];
    if (c === '@') { i += 2; return; }
    if (c === '*') { i = jusque('*@', i + 2); return; }
    if (c === '(' || c === '{') { ecrire(';' + c); i += 2; pile.push({ genre: 'code', prof: 1 }); return; }
    MOT.lastIndex = i + 1;
    let mot = MOT.exec(t)?.[0];
    if (!mot || /[A-Za-z\d]/.test(t[i - 1] ?? '')) { i++; return; }   // « nom@site.fr »
    let fin = i + 1 + mot.length;
    if (!pile[pile.length - 1].balise && lireDirective(mot, fin)) return;
    if (mot === 'code' || mot === 'functions' || mot === 'section') {
      const r = (mot === 'section' ? /\s+\w+\s*\{/y : /\s*\{/y);
      r.lastIndex = fin;
      const o = r.exec(t);
      if (o) { ecrire(';'); if (mot === 'section') ecrire('{'); i = r.lastIndex; pile.push({ genre: 'code', prof: 1, nu: mot !== 'section' }); return; }
    }
    ecrire(';');
    if (INSTRUCTIONS.has(mot)) { ecrire(mot); i = fin; pile.push({ genre: 'code', prof: 0, faire: mot === 'do' }); return; }
    if (mot === 'await') {
      ATTENTE.lastIndex = i + 1;
      if (ATTENTE.test(t)) { MOT.lastIndex = ATTENTE.lastIndex; const r = MOT.exec(t); if (r) { ecrire('await '); mot = r[0]; fin = MOT.lastIndex; } }
    }
    ecrire(mot); i = fin;
    suivre();
  };

  const finCode = (c) => {
    pile.pop();
    if (c.suite) suivre(); else ecrire(';');
  };
  const lireCode = (c) => {
    CODE.lastIndex = i;
    const k = CODE.exec(t)?.index ?? t.length;
    ecrire(t.slice(i, k)); i = k;
    if (i === t.length) return;
    const s = t[i];
    if (s === '"' || s === '$' || s === '@') {
      LITTERAL.lastIndex = i;
      if (LITTERAL.test(t)) {
        const r = masquer(t, i);
        if (AVANT_VUE.test(t.slice(Math.max(0, i - 60), i)) && r.chaines.length === 1) vues.add(r.chaines[0]);
        for (const x of r.chaines) chaines.push(x);
        // Une chaîne ne laisse que des blancs : le signe qui précède ne doit pas passer pour un début d'instruction.
        ecrire(r.m); dernier = '"'; i = r.fin;
        return;
      }
      if (s !== '@') { i++; return; }
      const n = t[i + 1];
      if (n === '*') i = jusque('*@', i + 2);
      else if (n === ':') { ecrire(';'); i += 2; pile.push(nouvelleBalise('balises', true)); }
      else if (n === '<') { i++; pile.push(nouvelleBalise('balises')); }
      else {
        MOT.lastIndex = ++i;
        const mot = MOT.exec(t)?.[0];
        if (mot && /[{};]/.test(dernier)) lireDirective(mot, i + mot.length);
      }
      return;
    }
    if (s === '/') {
      if (t[i + 1] === '/') i = jusque('\n', i, 0); else if (t[i + 1] === '*') i = jusque('*/', i + 2); else { ecrire('/'); i++; }
      return;
    }
    if (s === '#') { i = jusque('\n', i, 0); return; }
    if (s === "'") { CARACTERE.lastIndex = i; const r = CARACTERE.exec(t); if (r) { ecrire(' '); dernier = "'"; } i += r ? r[0].length : 1; return; }
    if (s === '<') {
      // Au début d'une instruction, « < » ouvre une balise ; ailleurs, c'est un générique ou une comparaison.
      if (/[{};:]/.test(dernier) && /[A-Za-z!/]/.test(t[i + 1] ?? '')) { ecrire(';'); pile.push(nouvelleBalise('balises')); } else { ecrire('<'); i++; }
      return;
    }
    i++;
    if (s === ';') { ecrire(s); if (!c.prof) finCode(c); return; }
    if (s === '{' || s === '(' || s === '[') { c.prof++; ecrire(s); return; }
    c.prof--;
    if (c.prof > 0 || !c.nu) ecrire(s);
    if (c.prof > 0) return;
    if (c.prof < 0) { finCode(c); return; }
    if (c.faire !== undefined) {   // une instruction : sa condition se referme avant son bloc
      if (s !== '}') return;
      const re = c.faire ? PROLONGE_DO : PROLONGE;
      re.lastIndex = i;
      if (re.test(t)) { c.faire = false; return; }
    }
    finCode(c);
  };

  // Fin d'une balise ouvrante ou fermante, `i` étant après son « > ».
  const finBalise = (c) => {
    const { nom: n, fermante, attrs } = c.balise, seule = t[i - 2] === '/' || VIDES.has(n);
    c.balise = null;
    if (attrs) {
      const adresse = attrs.href ?? attrs.action ?? attrs.src;
      if (n === 'partial') { if (attrs.name) vues.add(attrs.name); }
      else if (adresse && ADRESSE.test(adresse)) {
        if (n === 'script' || (n === 'link' && /\bstylesheet\b/i.test(attrs.rel || ''))) ressources.add(adresse);
        else if (n !== 'link') liens.add(adresse.replace(/^~\//, '/'));
      }
    }
    if (!fermante && !seule && FIN_SCRIPT[n]) { const re = FIN_SCRIPT[n]; re.lastIndex = i; i = re.exec(t)?.index ?? t.length; }
    if (c.genre !== 'balises' || c.ligne) return;
    if (fermante) c.niveau--; else if (!seule) c.niveau++;
    if (c.niveau <= 0) { pile.pop(); ecrire(';'); }
  };
  const attribut = (c, n, valeur) => {
    const { nom: b, composant, attrs } = c.balise;
    if (attrs && n in attrs && attrs[n] === undefined) attrs[n] = valeur;
    if (n[0] === '@') { ecrire(`;(${masque(valeur)});`); return; }
    // « TItem="Produit" » nomme le type d'un composant générique.
    if (composant && /^T(?:[A-Z]\w*)?$/.test(n) && /^[A-Z][\w.]*$/.test(valeur)) ecrire(`;typeof(${valeur});`);
    else if (composant ? VALEUR_CODE.test(valeur) : b === 'component' && /^typeof\(/.test(valeur)) ecrire(`;(${masque(valeur)});`);
  };
  const lireBalisage = (c) => {
    if (c.guillemet) {
      const re = c.guillemet === '"' ? /["@]/g : /['@]/g;
      re.lastIndex = i;
      i = re.exec(t)?.index ?? t.length;
      if (t[i] === '@') transition(); else { c.guillemet = ''; i++; }
      return;
    }
    if (c.balise) {
      const s = t[i];
      if (s === '>') { i++; finBalise(c); return; }
      if (s === '"' || s === "'") { c.guillemet = s; i++; return; }
      ATTRIBUT.lastIndex = i;
      const r = ATTRIBUT.exec(t);
      if (r) {
        const de = ATTRIBUT.lastIndex, f = t.indexOf(r[2], de), valeur = f < 0 ? '' : t.slice(de, f);
        if (/^@on[a-z]+$/.test(r[1])) infos.evenements++;
        if (valeur.includes('@') || f < 0) { c.guillemet = r[2]; i = de; } else { attribut(c, r[1], valeur); i = f + 1; }
        return;
      }
      if (s === '@') { transition(); return; }
      NOM_ATTRIBUT.lastIndex = i;
      i += NOM_ATTRIBUT.exec(t)?.[0].length ?? 1;
      return;
    }
    const re = c.ligne ? /[@<\n]/g : /[@<]/g;
    re.lastIndex = i;
    i = re.exec(t)?.index ?? t.length;
    if (t[i] === '@') { transition(); return; }
    if (t[i] === '\n') { pile.pop(); return; }
    if (i === t.length) return;
    if (t.startsWith('<!--', i)) { i = jusque('-->', i + 4); if (c.genre === 'balises' && !c.ligne && !c.niveau) pile.pop(); return; }
    BALISE.lastIndex = i;
    const r = BALISE.exec(t);
    if (!r) { i++; if (c.genre === 'balises' && !c.ligne && !c.niveau) pile.pop(); return; }
    i = BALISE.lastIndex;
    // En Blazor, une balise à majuscule, ou écrite avec son espace de noms, est un composant.
    const composant = forme === 'razor' && /^[A-Z]|\./.test(r[2]), n = composant ? r[2] : r[2].toLowerCase(), gardes = !r[1] && GARDES[n];
    if (composant && !r[1]) composants.add(n);
    c.balise = { nom: n, fermante: !!r[1], composant, attrs: gardes ? Object.fromEntries(gardes.map((g) => [g, undefined])) : null };
  };

  while (i < t.length) {
    const c = pile[pile.length - 1];
    if (c.genre === 'code') lireCode(c); else lireBalisage(c);
  }

  // Une vue .cshtml n'est le type de personne : son nom de classe est inventé par le compilateur.
  const classe = forme === 'razor' ? nom.replace(/\W/g, '_') : '_';
  const m = [
    ...usings.filter(Boolean).map((u) => `using ${u};\n`),
    `partial class ${classe}${meres.length ? ' : ' + meres.join(', ') : ''} {\n`,
    // Fournis par la classe mère de toute vue : ce ne sont pas des types du projet.
    forme === 'cshtml' ? 'dynamic Model; dynamic Html; dynamic Url; dynamic Component;\n' : '',
    ...sortie, '\n}',
  ].join('');
  return { m, chaines, infos: { ...infos, composants, vues, liens, ressources, types, classe } };
}

// Complète le relevé C# `e` de la classe traduite avec ce que seul un écran montre.
export function completer(e, chemin, { pages, chemins, evenements, espace, composants, vues, liens, ressources, types, classe }) {
  // La classe de l'écran n'est écrite nulle part ; son espace de noms dépend du projet (voir `rattacher`).
  delete e.declare; delete e.espaces;
  e.classes--;
  e.razor = formeRazor(chemin);
  if (e.razor === 'razor' && !chemin.endsWith(REGLAGES.razor)) e.nomme = classe;
  if (pages) e.pages = pages;
  if (chemins.size) e.chemins = [...chemins];
  if (evenements) e.evenements = evenements;
  if (espace) e.espace = espace;
  if (types.size) e.emploie = [...new Set([...(e.emploie || []), ...types])];
  for (const [cle, x] of Object.entries({ composants, vues, liens, ressources })) if (x.size) e[cle] = [...x].slice(0, cle === 'liens' ? 40 : undefined);
  return e;
}

// Un écran est une page s'il a une adresse (@page) ou si un contrôleur le rend : une vue hors de Shared et de
// Components, sans le « _ » qui marque les vues partielles. Sinon, c'est un composant.
export function classerRazor(base, dossiers, e) {
  const page = e.pages || (e.razor === 'cshtml' && !base.startsWith('_') && dossiers.includes('views') && !dossiers.some((d) => d === 'shared' || d === 'components'));
  return page ? { layer: 'interface', kind: 'page' } : { layer: 'front', kind: 'component' };
}

// ---- Rattachement ------------------------------------------------------------------

const dossierDe = (chemin) => chemin.slice(0, chemin.lastIndexOf('/') + 1);

// Le projet .NET d'un dossier : le .csproj le plus proche en remontant, { dossier, espace }, ou null. Son espace
// de noms est <RootNamespace>, à défaut son nom.
function lecteurDeProjets(racine) {
  const connus = new Map();
  const lire = (d) => {
    let noms;
    try { noms = fs.readdirSync(path.join(racine, d)).filter((f) => /\.csproj$/i.test(f)); } catch { return null; }
    if (noms.length !== 1) return null;
    let espace = '';
    try { espace = /<RootNamespace>\s*([\w.]+)\s*<\/RootNamespace>/.exec(fs.readFileSync(path.join(racine, d, noms[0]), 'utf8'))?.[1] || ''; } catch { /* illisible : son nom suffit */ }
    return { dossier: d, espace: espace || noms[0].replace(/\.csproj$/i, '').replace(/[^\w.]/g, '_') };
  };
  return (dossier) => {
    const vus = [];
    let trouve = null;
    for (let d = dossier; ; d = dossierDe(d.slice(0, -1))) {
      if (connus.has(d)) { trouve = connus.get(d); break; }
      vus.push(d);
      if ((trouve = lire(d)) || !d) break;
    }
    for (const d of vus) connus.set(d, trouve);
    return trouve;
  };
}

// Rend, pour chaque écran, { projet, espace, ouverts } : son projet .NET, son espace de noms et les espaces
// que lui ouvrent les fichiers de réglages de ses dossiers.
export function rattacher(recs, racine) {
  const ecrans = recs.filter((r) => r.e.razor), projetDe = lecteurDeProjets(racine), reglages = new Map(), fiches = new Map();
  for (const r of ecrans) if (r.chemin.endsWith('/' + REGLAGES[r.e.razor]) || r.chemin === REGLAGES[r.e.razor]) reglages.set(r.chemin, r.e);
  const joindre = (espace, sous) => [espace, ...sous.split('/').filter(Boolean).map((d) => d.replace(/\W/g, '_').replace(/^\d/, '_$&'))].filter(Boolean).join('.');
  for (const r of ecrans) {
    const dossier = dossierDe(r.chemin), projet = projetDe(dossier), ouverts = [];
    let espace = r.e.espace || '';
    // Du dossier de l'écran vers son projet : le @namespace le plus proche l'emporte, prolongé des sous-dossiers.
    for (let d = dossier; ; d = dossierDe(d.slice(0, -1))) {
      const g = reglages.get(d + REGLAGES[r.e.razor]);
      if (g) { ouverts.push(...(g.ouverts || [])); if (!espace && g.espace) espace = joindre(g.espace, dossier.slice(d.length)); }
      if (!d || d === projet?.dossier) break;
    }
    if (!espace && projet && r.e.razor === 'razor') espace = joindre(projet.espace, dossier.slice(projet.dossier.length));
    fiches.set(r, { projet, espace, ouverts });
  }
  return fiches;
}

// Les fichiers qu'un écran nomme : son code associé, les vues qu'il inclut, ses scripts et feuilles de style.
export function relierEcrans(fiches, ajouter, tous) {
  const parChemin = new Map(tous.map((r) => [r.chemin.toLowerCase(), r])), trouver = (c) => parChemin.get(path.posix.normalize(c).toLowerCase());
  for (const [r, { projet }] of fiches) {
    const dossier = dossierDe(r.chemin), base = projet?.dossier ?? '';
    ajouter(r, trouver(r.chemin + '.cs'), 'import');
    for (const v of r.e.vues || []) {
      if (/^(?:~?\/|\.\.?\/)|\.cshtml$/i.test(v)) { ajouter(r, trouver(/^~?\//.test(v) ? base + v.replace(/^~?\//, '') : dossier + v), 'include'); continue; }
      // Comme ASP.NET : le dossier de l'écran, puis ceux qui le contiennent, chacun avec son Shared.
      for (let d = dossier; ; d = dossierDe(d.slice(0, -1))) {
        const cible = trouver(`${d}${v}.cshtml`) || trouver(`${d}Shared/${v}.cshtml`) || trouver(`${d}Views/Shared/${v}.cshtml`);
        if (cible) { ajouter(r, cible, 'include'); break; }
        if (!d || d === base) break;
      }
    }
    for (const u of r.e.ressources || []) {
      const c = u.split(/[?#]/)[0].replace(/^~?\//, '');
      if (!/^[a-z][\w+.-]*:|^\/\//i.test(u)) ajouter(r, trouver(base + 'wwwroot/' + c), 'include');
    }
  }
}
