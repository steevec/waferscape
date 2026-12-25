import { retoursDe } from './boucles.js';
import { texte } from './langue.js';

// Regroupement des gros projets : au-delà de SEUIL éléments, la visionneuse ne dessine plus un
// bâtiment par fichier mais des bâtiments qui en rassemblent plusieurs (décision de Steeve du
// 16/12/2026 : un gros projet doit montrer des éléments plus imposants et rester lisible).
// Sans DOM ni three.js : se calcule et se teste hors navigateur (scripts/regroupement.test.js).
//
// Mesuré le 16/12/2026 (Chrome sans fenêtre, vraie carte graphique) : ≈ 5,4 ms par élément pour
// construire la ville, kanboard (1 857 éléments) prêt en 42,6 s, et 156 noms de secteurs qui se
// recouvrent sur la tranche du disque. Deux plafonds répondent aux deux symptômes :
//  - MODULES_MAX secteurs : les plus petits modules partagent le secteur « autres modules », chaque
//    fichier y garde son module d'origine (fiche) ;
//  - BATIMENTS_MAX bâtiments : dans chaque module, les fichiers de même couche et de même genre sont
//    rangés par chemin puis répartis en paquets contigus (un paquet = des voisins de dossier). Un lot
//    de n fichiers reçoit c·√n bâtiments (c, le plus grand qui tienne dans le plafond) : un gros
//    module a des bâtiments plus gros, pas seulement plus nombreux. Avec une taille de paquet égale
//    partout (premier essai, 17/12/2026), le dossier racine de kanboard (811 fichiers) prenait 103
//    bâtiments sur 274 (52 désormais), imposait la profondeur des anneaux à tous les secteurs et laissait le wafer vide.
// Sous le seuil, chaque fichier garde son bâtiment ; seuls les modules minuscules d'un projet très découpé
// partagent un secteur (fondrePetits). Sans eux, le projet est rendu tel quel, même objet. La démo : 166 éléments depuis le 17/12/2026
// (158 avant ses huit fichiers de configuration) ; express : 154.
//
// Un bâtiment regroupé : id « groupe:N », nom = dossier commun et ce qui le distingue (nommer), lignes et
// traits additionnés, complexité = la plus forte de ses fichiers (le fichier le plus complexe ne doit
// pas se fondre dans une moyenne), `membres` = ce qu'il contient. Un paquet d'un seul fichier reste
// l'élément d'origine (même id, même fiche). Les liens sont reportés sur les bâtiments ; ceux qui
// tombent à l'intérieur d'un même bâtiment disparaissent, les doublons n'en font qu'un, compté `n`.
export const SEUIL = 400;
// 30 et non plus 40 (17/12/2026) : chaque secteur réclame au bord de ses anneaux l'angle de son plus
// gros bâtiment : à 40, le disque de django mesurait 193 de rayon (cœur 79) ; à 30, 179 (cœur 46),
// pour 709 fichiers sur 2 804 dans « autres modules » (611 à 40). Kanboard : 189 à 40, 170 à 30.
export const MODULES_MAX = 30;
export const BATIMENTS_MAX = 300;
// Projet sous le seuil : au-delà de SECTEURS_MOYEN modules, les plus petits partagent « autres modules », mais
// jamais un module de plus de PETIT_MODULE éléments : quarante vrais modules restent quarante secteurs.
// Mesuré le 24/12/2026 sur un projet Next.js (chaque dossier de route est un module) : 398 éléments,
// 47 modules dont 20 d'un seul fichier. À 16 secteurs, le rayon du cœur passe de 62 à 23 et celui du disque de
// 126 à 94 ; à 24, le cœur reste à 32 ; à 10, 72 fichiers perdent leur secteur au lieu de 45.
export const SECTEURS_MOYEN = 16;
export const PETIT_MODULE = 5;
export const AUTRES = texte('other modules', 'autres modules');

const cheminDe = (e) => String(e.path || e.name || e.id || '');
// Dossier commun à des chemins (sans le nom de fichier), '' s'il n'y en a pas.
function dossierCommun(chemins) {
  const parts = chemins.map((c) => c.replace(/\\/g, '/').split('/').slice(0, -1));
  let n = Math.min(...parts.map((p) => p.length));
  for (let i = 0; i < n; i++) if (parts.some((p) => p[i] !== parts[0][i])) { n = i; break; }
  return parts[0].slice(0, n).join('/');
}

const segments = (chemin) => chemin.replace(/\\/g, '/').split('/');
// Un nom trop long perd son milieu : début et fin distinguent mieux deux voisins (« test_user_… »).
function court(nom, max = 24) {
  const c = [...nom];
  return c.length <= max ? nom : c.slice(0, max - 10).join('') + '…' + c.slice(-9).join('');
}

// Ce que couvre un paquet, rangé par chemin : du premier au dernier nom juste sous son dossier commun
// (« analyse → cache »). Les tables se disent par leur nom : elles partagent souvent un même fichier.
function bornesDe(b) {
  const profondeur = b.path ? segments(b.path).length : 0;
  const bouts = [b.membres[0], b.membres[b.membres.length - 1]];
  const dire = (m, extension) => {
    if (b.kind === 'table') return String(m.name);
    const s = segments(cheminDe(m)), nom = s[profondeur];
    return extension || s.length > profondeur + 1 ? nom : nom.replace(/(.)\.[^.]*$/, '$1');
  };
  let [de, a] = bouts.map((m) => dire(m, false));
  if (de === a) [de, a] = bouts.map((m) => dire(m, true));
  return [de, a];
}
const intervalle = ([de, a]) => (de === a ? court(de) : `${court(de)} → ${court(a)}`);

// Noms des bâtiments regroupés, tous différents. Mesuré le 23/12/2026 : avec « dossier · N fichiers » seul,
// Nexa portait 38 fois « tests · 23 fichiers ». Seul de son dossier, un bâtiment garde ce nom ; deux dossiers
// homonymes montrent leur parent (« app/Template ») ; plusieurs bâtiments d'un même dossier disent leur
// intervalle, le nombre de fichiers restant dans la fiche. Le numéro ne sert qu'en dernier recours.
function nommer(batiments, dejaPris) {
  const dossiers = [...new Set(batiments.map((b) => b.path))];
  const fin = (d, n) => segments(d).slice(-n).join('/');
  const homonymes = new Map();
  for (const d of dossiers) homonymes.set(fin(d, 1), [...(homonymes.get(fin(d, 1)) || []), d]);
  const etiquettes = new Map(dossiers.map((d) => {
    const freres = homonymes.get(fin(d, 1)), total = segments(d).length;
    let n = 1;
    while (n < total && freres.some((x) => x !== d && fin(x, n) === fin(d, n))) n++;
    const s = segments(fin(d, n));
    return [d, s.length > 2 ? `${s[0]}/…/${s[s.length - 1]}` : s.join('/')];
  }));
  const parDossier = new Map();
  for (const b of batiments) parDossier.set(b.path, (parDossier.get(b.path) || 0) + 1);
  const pris = new Set(dejaPris);
  for (const b of batiments) {
    const compte = `${b.membres.length} ${b.kind === 'table' ? 'tables' : texte('files', 'fichiers')}`;
    // Bornes entières et dossier : de quoi écrire le nom court de la vue rapprochée (noms.js, nommerLots).
    b.dossier = etiquettes.get(b.path);
    b.bornes = parDossier.get(b.path) > 1 ? bornesDe(b) : null;
    const base = [b.dossier, b.bornes ? intervalle(b.bornes) : compte].filter(Boolean).join(' · ');
    let nom = base;
    if (pris.has(nom) && !base.endsWith(compte)) nom = `${base} · ${compte}`;
    for (let i = 2; pris.has(nom); i++) nom = `${base} (${i})`;
    pris.add(nom);
    b.name = nom;
  }
}

const moduleDe = (e) => e.module || texte('no module', 'sans module');
// Modules de ces éléments, du plus fourni au moins fourni, et leur effectif.
function compterModules(elements) {
  const comptes = new Map();
  for (const e of elements) comptes.set(moduleDe(e), (comptes.get(moduleDe(e)) || 0) + 1);
  return { comptes, parTaille: [...comptes.keys()].sort((a, b) => comptes.get(b) - comptes.get(a) || (a < b ? -1 : 1)) };
}
// Ordre des secteurs : celui que le modèle déclare, puis les autres modules gardés, « autres modules » en dernier.
const ordonner = (model, parTaille, gardes) => [...new Set([
  ...(Array.isArray(model.modules) ? model.modules.filter((m) => gardes.has(m)) : []),
  ...parTaille.filter((m) => gardes.has(m)), ...(gardes.size < parTaille.length ? [AUTRES] : [])])];
const deplacer = (e) => ({ ...e, module: AUTRES, moduleOrigine: moduleDe(e) });

// Projet sous le seuil : mêmes bâtiments, mêmes identifiants, mêmes liens ; seul le secteur des petits modules change.
function fondrePetits(model, valides, secteursMax) {
  const core = valides.find((e) => e.layer === 'interface');
  const { comptes, parTaille } = compterModules(valides.filter((e) => e !== core));
  if (parTaille.length <= secteursMax) return model;
  // Un module d'un seul élément ne garde pas son secteur : sur quarante routes d'un fichier, l'alphabet en
  // choisirait douze. Sauf s'il ne reste pas deux modules plus fournis : tout finirait dans un seul secteur.
  const plancher = parTaille.filter((m) => comptes.get(m) > 1).length > 1 ? 1 : 0;
  const gardes = new Set(parTaille.filter((m, i) => (i < secteursMax - 1 && comptes.get(m) > plancher) || comptes.get(m) > PETIT_MODULE));
  // Un seul module à déplacer ne ferait que perdre son nom.
  if (parTaille.length - gardes.size < 2) return model;
  const elements = model.elements.map((e) => (!e || typeof e !== 'object' || e === core || gardes.has(moduleDe(e)) ? e : deplacer(e)));
  return { ...model, modules: ordonner(model, parTaille, gardes), elements };
}

export function regrouper(model, { seuil = SEUIL, modulesMax = MODULES_MAX, batimentsMax = BATIMENTS_MAX, secteursMoyen = SECTEURS_MOYEN } = {}) {
  const tous = Array.isArray(model?.elements) ? model.elements : [];
  const valides = tous.filter((e) => e && typeof e === 'object');
  if (valides.length <= seuil) return fondrePetits(model, valides, secteursMoyen);
  const core = valides.find((e) => e.layer === 'interface');
  const autres = valides.filter((e) => e !== core);

  // 1. Secteurs : les modules les plus fournis gardent le leur, les autres partagent AUTRES.
  const { parTaille } = compterModules(autres);
  const gardes = new Set(parTaille.length > modulesMax ? parTaille.slice(0, modulesMax - 1) : parTaille);
  const secteurDe = (e) => (gardes.has(moduleDe(e)) ? moduleDe(e) : AUTRES);

  // 2. Lots : même secteur, même couche, même genre ; rangés par chemin.
  const lots = new Map();
  for (const e of autres) {
    const cle = secteurDe(e) + '\u0000' + e.layer + '\u0000' + e.kind;
    if (!lots.has(cle)) lots.set(cle, []);
    lots.get(cle).push(e);
  }
  // À chemin égal (tables d'un même fichier SQL), par nom : l'intervalle affiché dit alors vrai.
  const comparer = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  for (const lot of lots.values()) lot.sort((a, b) => comparer(cheminDe(a), cheminDe(b)) || comparer(String(a.name || ''), String(b.name || '')));

  // 3. Nombre de bâtiments d'un lot de n fichiers : min(n, ⌈c·√n⌉), c le plus grand qui tienne dans le
  //    plafond (le cœur compte pour un). Au pire c → 0 : un bâtiment par lot.
  const budget = Math.max(1, batimentsMax - (core ? 1 : 0));
  const tailles = [...lots.values()].map((l) => l.length);
  const nbDe = (n, c) => Math.min(n, Math.max(1, Math.ceil(c * Math.sqrt(n))));
  const compte = (c) => tailles.reduce((s, n) => s + nbDe(n, c), 0);
  let bas = 0, haut = Math.sqrt(Math.max(1, ...tailles));
  for (let i = 0; i < 50; i++) { const c = (bas + haut) / 2; if (compte(c) <= budget) bas = c; else haut = c; }
  const c = bas;

  // 4. Bâtiments.
  const pris = new Set(valides.map((e) => e.id));
  let numero = 0;
  const nouvelId = () => { let id; do id = 'groupe:' + ++numero; while (pris.has(id)); pris.add(id); return id; };
  const vers = new Map(); // id d'origine -> id du bâtiment qui le porte
  const elements = core ? [core] : [];
  let regroupes = 0;
  for (const lot of lots.values()) {
    const nb = nbDe(lot.length, c);
    for (let i = 0; i < nb; i++) {
      const paquet = lot.slice(Math.round((i * lot.length) / nb), Math.round(((i + 1) * lot.length) / nb));
      const secteur = secteurDe(paquet[0]);
      if (paquet.length === 1) {
        const e = paquet[0];
        const pose = secteur === moduleDe(e) ? e : deplacer(e);
        elements.push(pose); vers.set(e.id, e.id);
        continue;
      }
      const id = nouvelId(), dossier = dossierCommun(paquet.map(cheminDe));
      const features = {};
      for (const e of paquet) for (const [k, v] of Object.entries(e.features || {})) if (Number.isFinite(v) && v >= 0) features[k] = (features[k] || 0) + v;
      const nombre = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
      elements.push({
        id,
        name: '', // posé par nommer(), une fois tous les bâtiments connus
        path: dossier,
        layer: paquet[0].layer,
        module: secteur,
        kind: paquet[0].kind,
        lines: paquet.reduce((s, e) => s + nombre(e.lines), 0),
        complexity: Math.max(...paquet.map((e) => (Number.isFinite(e.complexity) ? e.complexity : 0.5))),
        features,
        membres: paquet.map((e) => ({ id: e.id, name: e.name || e.id || e.kind, path: e.path || '', lines: nombre(e.lines), module: moduleDe(e), ...(Array.isArray(e.routes) && { routes: e.routes }) })),
      });
      for (const e of paquet) vers.set(e.id, id);
      regroupes += paquet.length;
    }
  }
  if (core) vers.set(core.id, core.id);
  const groupes = elements.filter((e) => !vers.has(e.id));
  nommer(groupes, elements.filter((e) => vers.has(e.id)).map((e) => e.name));

  // 5. Liens reportés sur les bâtiments.
  const liens = new Map();
  for (const l of Array.isArray(model.links) ? model.links : []) {
    const from = vers.get(l?.from), to = vers.get(l?.to);
    if (from === undefined || to === undefined || from === to) continue;
    const cle = from + '\u0000' + to + '\u0000' + l.kind;
    const deja = liens.get(cle);
    // `refs` (références relevées dans le code) s'additionne : il règle la cadence des impulsions du bus.
    const refs = l.refs > 0 ? l.refs : 1;
    const lien = deja ?? { ...l, from, to, n: 0, refs: 0 };
    lien.n += l.n || 1; lien.refs += refs;
    if (!deja) {
      // Ces champs décrivent deux fichiers, pas deux bâtiments : ils se lisent dans `origine`.
      for (const champ of ['deferred', 'back', 'backKind', 'retours']) delete lien[champ];
      liens.set(cle, lien);
    }
    // Les retours se comptent pour la fiche du bâtiment, sans second bus : `refs` couvre déjà les deux sens.
    for (const [kind, r] of Object.entries(retoursDe(l))) { lien.retours ??= {}; lien.retours[kind] = (lien.retours[kind] || 0) + r; }
  }

  // Une entrée qui n'est pas un élément reste dans la liste : la disposition la signale (layout.js).
  elements.push(...tous.filter((e) => !e || typeof e !== 'object'));

  const modules = ordonner(model, parTaille, gardes);
  return {
    ...model,
    modules,
    elements,
    links: [...liens.values()],
    // De quoi répondre fichier par fichier (fiche.js, vueDe ; filtre.js) : éléments et liens d'avant le
    // regroupement, par référence, y compris les liens internes à un bâtiment, et `vers`, id de fichier → id du
    // bâtiment qui le porte.
    origine: { elements: valides, links: Array.isArray(model.links) ? model.links.filter((l) => l && typeof l === 'object') : [], vers },
    regroupement: { elements: valides.length, batiments: elements.length, regroupes, modules: parTaille.length, secteurs: modules.length },
  };
}
