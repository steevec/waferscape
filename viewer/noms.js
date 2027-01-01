// Noms des bâtiments proches : en s'approchant, les fichiers et les tables se lisent comme les rues d'un plan.
// Choix de ceux qu'on montre, sans DOM ni three.js : se teste hors navigateur (scripts/noms.test.js).
// Chaque limite a deux seuils, un pour apparaître et un, plus souple, pour rester : sans cela un nom posé
// juste à la limite clignoterait à chaque mouvement de la vue.

import { texte } from './langue.js';

export const NOMS_MAX = 12, NOM_MAX = 26, NOM_LARGE = 34, HAUTEUR_NOM = 18;
// Taille du bâtiment à l'écran (diagonale de son emprise, px) ; part de son toit que ses voisins laissent
// voir ; vide autour du nom (px) ; recul de la vue rapporté à celui de la vue d'ensemble, où rien n'est nommé.
export const TAILLE = { apparaitre: 105, rester: 85 };
const VUE = { apparaitre: 0.8, rester: 0.4 }, AIR = { apparaitre: 8, rester: 2 }, RECUL = { apparaitre: 0.72, rester: 0.8 };
// Un nom déjà montré compte comme plus proche du centre : un voisin à peine mieux placé ne le chasse pas.
const FIDELITE = 0.7;

export const assezPres = (recul, deja) => recul < (deja ? RECUL.rester : RECUL.apparaitre);

// Nom à écrire pour un fichier ou une table. Trop long, il est coupé au milieu : le début dit le sujet, la fin
// l'extension ou ce qui distingue deux voisins.
export function nomCourt(e, max = NOM_MAX) {
  const lettres = [...String(e.name || e.id || e.kind || '')];
  if (lettres.length <= max) return lettres.join('');
  const fin = Math.floor((max - 1) * 0.42);
  return lettres.slice(0, max - 1 - fin).join('').trimEnd() + '…' + lettres.slice(-fin).join('').trimStart();
}

// Fichiers qui portent le même nom : id → nom précédé du plus court dossier qui les sépare (« cycle/rendre.mjs »),
// « ./ » à la racine. Un nom unique n'y est pas. Mesuré le 01/01/2027 : 77 fichiers sur 178 dans un même projet.
// Ni table (son chemin est celui du schéma) ni bâtiment regroupé (nommerLots). Au-delà de NOM_LARGE, le dossier
// est coupé, pas le nom ; on garde le bout qui distingue, et un numéro ne sert qu'en dernier recours.
export function nommerHomonymes(elements) {
  const groupes = new Map(), noms = new Map();
  for (const e of elements) {
    if (Array.isArray(e.membres) || e.kind === 'table' || !e.name || !e.path) continue;
    const dossiers = String(e.path).split(/[\\/]+/).filter((s) => s && s !== '.').slice(0, -1);
    if (!groupes.has(e.name)) groupes.set(e.name, []);
    groupes.get(e.name).push({ e, dossiers });
  }
  for (const freres of groupes.values()) {
    if (freres.length < 2) continue;
    // Combien de frères finissent par les mêmes n dossiers : compté une fois, sans les comparer deux à deux.
    const fin = (f, n) => f.dossiers.slice(-n).join('/'), comptes = new Map();
    for (const f of freres) for (let n = 1; n <= f.dossiers.length; n++) comptes.set(fin(f, n), (comptes.get(fin(f, n)) || 0) + 1);
    for (const f of freres) {
      let n = 1;
      while (n < f.dossiers.length && comptes.get(fin(f, n)) > 1) n++;
      f.suite = f.dossiers.length ? f.dossiers.slice(-n) : ['.'];
    }
    const nom = nomCourt(freres[0].e), place = NOM_LARGE - [...nom].length - 1;
    let choix;
    for (const couper of [coupe, coupeDebut, (t, max) => nomCourt({ name: t }, max)]) {
      choix = freres.map((f) => dossierCourt(f.suite, place, couper) + '/' + nom);
      if (new Set(choix).size === choix.length) break;
    }
    const pris = new Set();
    freres.forEach((f, k) => {
      let unique = choix[k];
      for (let i = 2; pris.has(unique); i++) unique = `${choix[k]} (${i})`;
      pris.add(unique);
      noms.set(f.e.id, unique);
    });
  }
  return noms;
}

// Le premier dossier de la suite est celui qui distingue ; ceux du milieu se taisent avant lui.
function dossierCourt(suite, place, couper) {
  const entier = suite.join('/');
  if ([...entier].length <= place) return entier;
  const tient = [...suite[0]].length <= place - 2;
  return suite.length > 1 && tient ? suite[0] + '/…' : couper(suite[0], place);
}

// Noms courts des bâtiments regroupés (dossier et bornes posés par regroupement.js), tous différents : id → nom.
// Le nom complet reste dans la fiche. Une seule règle, « tête · premier → dernier » :
//  - chaque borne est coupée entre deux mots et reçoit autant de mots que NOM_MAX le permet ; si un seul mot par
//    borne n'y tient pas, le nom s'élargit jusqu'à NOM_LARGE plutôt que de couper un mot ;
//    « server · boucle-a… → cerveau-… » ne disait ni l'un ni l'autre (24/12/2026, 299 bâtiments de Nexa) ;
//  - la tête est le début commun aux deux bornes (« vocal-mcp · articles → git »), sinon le dossier ;
//  - le dossier se tait quand le secteur porte déjà son nom ou que le genre le dit (« tests ») ;
//  - la flèche ou le nombre de fichiers reste toujours : un lot ne se lit pas comme un seul fichier.
export function nommerLots(elements) {
  const noms = new Map(), pris = new Set();
  for (const e of elements) if (Array.isArray(e.membres)) {
    let nom = nomLot(e, NOM_MAX);
    // Homonymes de deux dossiers (« depot → file ») : le dossier revient, puis davantage de mots.
    for (let max = NOM_MAX; pris.has(nom) && max <= NOM_MAX + 16; max += 8) nom = nomLot(e, max, true);
    const base = nom;
    for (let i = 2; pris.has(nom); i++) nom = `${base} (${i})`;
    pris.add(nom);
    noms.set(e.id, nom);
  }
  return noms;
}

const simple = (t) => String(t || '').toLowerCase().replace(/^_+|_+$/g, '').replace(/s$/, '');
const coupe = (t, n) => { const c = [...t]; return c.length <= n ? t : c.slice(0, n - 1).join('') + '…'; };
const coupeDebut = (t, n) => { const c = [...t]; return c.length <= n ? t : '…' + c.slice(1 - n).join(''); };
// Débuts possibles d'un nom, du plus court au nom entier, un mot de plus à chaque fois (tiret, point, espace, souligné
// ou majuscule). Un mot d'une ou deux lettres ne finit pas un début : « cerveau-de » et « a » n'apprennent rien.
function debuts(t) {
  const sortie = [];
  for (const { index } of t.matchAll(/[-_. ]+|(?<=[\p{Ll}\d])(?=\p{Lu})/gu)) if (/[\p{L}\d]{3}$/u.test(t.slice(0, index))) sortie.push(t.slice(0, index));
  return [...sortie, t];
}
// Mots entiers par lesquels les deux bornes commencent, séparateur compris ; '' si l'une n'a rien après.
function communDe(de, a) {
  let commun = '';
  for (const d of debuts(de).slice(0, -1)) {
    const tete = d + (/^[-_. ]+/.exec(de.slice(d.length))?.[0] || '');
    if (!a.startsWith(tete) || (tete === d && !/^\p{Lu}/u.test(a.slice(d.length)))) break;
    if (tete.length < a.length && tete.length < de.length) commun = tete;
  }
  return commun;
}

function nomLot(e, max, avecDossier = false) {
  const compte = `${e.membres.length} ${e.kind === 'table' ? 'tables' : texte('files', 'fichiers')}`;
  const dossier = e.dossier || '';
  if (!e.bornes || e.bornes[0] === e.bornes[1]) {
    const sujet = e.bornes ? e.bornes[0] : dossier;
    return sujet ? `${coupe(sujet, max - compte.length - 3)} · ${compte}` : compte;
  }
  // Le genre dit déjà qu'un fichier est un test : « test_ » devant et « .test » derrière prennent la place du sujet.
  const sansGenre = (t) => (e.kind === 'test' && t.replace(/^tests?[-_.]|[-_.](?:test|spec)s?(?=\.|$)/gi, '')) || t;
  let [de, a] = e.bornes.map(sansGenre);
  if (de === a) [de, a] = e.bornes;
  const commun = avecDossier ? '' : communDe(de, a);
  [de, a] = [de.slice(commun.length), a.slice(commun.length)];
  const nu = simple(dossier.split('/').pop()), tait = !avecDossier && (nu === simple(e.module) || nu === simple(e.kind));
  const tete = commun ? commun.replace(/[-_. ]+$/, '') : tait ? '' : dossier;
  const choix = [debuts(de), debuts(a)], rang = [0, 0];
  const longueur = (t) => [...t].length;
  // Deux bornes qui commencent par le même mot (« file → file-verif ») vont jusqu'au mot qui les sépare.
  while (choix[0][rang[0]] === choix[1][rang[1]]) for (const k of [0, 1]) rang[k] = Math.min(rang[k] + 1, choix[k].length - 1);
  const taille = () => longueur(choix[0][rang[0]]) + longueur(choix[1][rang[1]]) + 3;
  // La tête cède la place avant les bornes, sans descendre sous neuf lettres ; un mot trop long à lui seul est coupé.
  max = Math.max(max, Math.min(NOM_LARGE, taille() + (tete ? longueur(tete) + 3 : 0)));
  const place = tete && Math.min(longueur(tete), Math.max(9, max - taille() - 3));
  const reste = max - (place ? place + 3 : 0);
  // Un mot de plus à la borne la plus courte d'abord, tant que tout tient.
  for (let ajout = true; ajout;) {
    ajout = false;
    for (const k of [0, 1].sort((x, y) => longueur(choix[x][rang[x]]) - longueur(choix[y][rang[y]]) || x - y)) {
      if (rang[k] >= choix[k].length - 1) continue;
      rang[k]++;
      if (taille() <= reste) { ajout = true; break; }
      rang[k]--;
    }
  }
  let bornes = [choix[0][rang[0]], choix[1][rang[1]]];
  if (taille() > reste) {
    const part = Math.floor((reste - 3) / 2), libre = bornes.map((t) => Math.max(0, part - longueur(t)));
    bornes = bornes.map((t, k) => coupe(t, part + libre[1 - k]));
  }
  return (place ? coupe(tete, place) + ' · ' : '') + bornes.join(' → ');
}

const touche = (a, b, air) => a.x < b.x + b.l + air && b.x < a.x + a.l + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;

// candidats : [{ id, x, y, l, taille }], x et y au milieu du nom, en px. obstacles : rectangles { x, y, l, h } des noms
// de modules et des panneaux. affiches : identifiants montrés jusqu'ici. partVisible(id) : entre 0 et 1, demandée
// en dernier et seulement pour un nom qui tient, car c'est le calcul le plus cher.
// Rend [{ id, x, y, l, h }], x et y au coin haut gauche ; les plus proches du centre sont servis d'abord.
export function choisirNoms({ candidats, largeur, hauteur, obstacles = [], affiches = new Set(), max = NOMS_MAX, partVisible = () => 1 }) {
  const rang = (c) => Math.hypot(c.x - largeur / 2, c.y - hauteur / 2) * (affiches.has(c.id) ? FIDELITE : 1);
  const poses = [];
  for (const { c } of candidats.map((c) => ({ c, r: rang(c) })).sort((a, b) => a.r - b.r)) {
    if (poses.length >= max) break;
    const seuil = affiches.has(c.id) ? 'rester' : 'apparaitre', air = AIR[seuil];
    if (c.taille < TAILLE[seuil]) continue;
    const nom = { id: c.id, x: c.x - c.l / 2, y: c.y - HAUTEUR_NOM / 2, l: c.l, h: HAUTEUR_NOM };
    if (nom.x < air || nom.y < air || nom.x + nom.l > largeur - air || nom.y + nom.h > hauteur - air) continue;
    if (obstacles.some((o) => touche(nom, o, air)) || poses.some((p) => touche(nom, p, air))) continue;
    if (partVisible(c.id) < VUE[seuil]) continue;
    poses.push(nom);
  }
  return poses;
}
