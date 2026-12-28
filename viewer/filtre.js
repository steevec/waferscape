// Ce qui reste allumé quand on isole une partie de la ville : une couche (un anneau), un genre, ce qui n'a aucun lien, ce qui
// a changé selon git, ce qui dépend en boucle, ce qu'aucun test n'importe ou une langue (légende), un module (son nom au bord du wafer) ou les liens d'un bâtiment (sa fiche). Un seul filtre à la fois,
// combiné aux genres masqués depuis la légende (les tests, pour lire le code), autant qu'on veut.
// Sans DOM ni three.js : tout se calcule et se teste hors navigateur (scripts/filtre.test.js).
import { boucles, lienDeBoucle } from './boucles.js';
import { fichiersEn } from './langages.js';
import { sansTest } from './sans-test.js';
import { dependants } from './dependants.js';

// filtre : null, ou { type: 'couche' | 'genre' | 'module' | 'langue' | 'liens' | 'dependants' | 'sans-lien' | 'modifies' | 'boucles' | 'sans-test', valeur } (valeur : couche,
// genre, module, langue (langages.js), id d'élément ; null pour les quatre derniers).
export const memeFiltre = (a, b) => a?.type === b?.type && a?.valeur === b?.valeur;

// Ids des fichiers et des tables sans aucun lien détecté, ni entrant ni sortant. Lu sur les liens d'avant le
// regroupement (un lien interne à un bâtiment compte) et d'avant le plafond de dessin (plafond.js) : un lien
// non dessiné reste un lien. Ce n'est pas du code mort : un script lancé à la main ou un chargement dynamique
// n'a pas de lien relevé.
export function sansLien(model) {
  const { elements, links } = model.origine ?? model;
  const isoles = new Set((elements || []).filter((e) => e && typeof e === 'object').map((e) => e.id)), presents = new Set(isoles);
  for (const l of links || []) if (l && l.from !== l.to && presents.has(l.from) && presents.has(l.to)) { isoles.delete(l.from); isoles.delete(l.to); }
  return isoles;
}

// Ids des fichiers changés depuis le dernier commit selon git (analyzer/git.js), d'avant le regroupement.
export function modifies(model) {
  return new Set(((model.origine ?? model).elements || []).filter((e) => e?.modified).map((e) => e.id));
}
// Filtres par liste d'ids, relevée sur les fichiers. Seule la langue a une valeur.
const LISTES = { 'sans-lien': sansLien, modifies, boucles: (model) => boucles(model), 'sans-test': sansTest, langue: fichiersEn };
// Champ d'un élément que compare chaque filtre à valeur.
const CHAMPS = { couche: 'layer', genre: 'kind', module: 'module' };

// Les bus de la ville qui portent au moins un de ces liens, donnés de fichier à fichier. Sans regroupement, eux-mêmes.
function busPortant(model, garde) {
  const { origine } = model;
  if (!origine) return garde;
  const cle = (from, to, kind) => from + '\u0000' + to + '\u0000' + kind;
  const bus = new Set(origine.links.filter(garde).map((l) => cle(origine.vers.get(l.from), origine.vers.get(l.to), l.kind)));
  return (l) => bus.has(cle(l.from, l.to, l.kind));
}

// Ce que garde un filtre, sans compter les genres masqués : { allume(element), garde(lien) }, ou null sans filtre.
//   genre  : ses bâtiments ; tous les bus restent.
//   couche : les bâtiments de son anneau, et les bus qui les touchent. Une page hors du cœur est de la couche
//            interface : isoler une autre couche l'éteint.
//   module : ses bâtiments, et les bus qui y entrent, en sortent ou le parcourent.
//   liens  : le bâtiment, ses voisins directs dans les deux sens, et les seuls bus qui le touchent. Pour un
//            fichier d'un bâtiment regroupé : son bâtiment, et les seuls bus qui portent un lien de ce fichier.
//   sans-lien : les bâtiments sans lien, ou qui regroupent au moins un fichier sans lien ; aucun bus.
//   modifies  : de même, les bâtiments d'un fichier changé depuis le dernier commit.
//   boucles   : de même, les bâtiments d'un fichier pris dans une boucle, et les seuls bus internes à une boucle.
//   sans-test : de même, les bâtiments d'un fichier qu'aucun test n'importe ; aucun bus.
//   langue    : de même, les bâtiments d'un fichier de cette langue ; aucun bus.
// Le cœur reste allumé comme repère, sauf pour ces cinq derniers, où il dirait un lien, une absence de lien ou
// de test, un changement ou une langue qui n'existe pas.
function choisir(model, filtre) {
  if (!filtre) return null;
  const { type, valeur } = filtre;
  if (type === 'dependants') {
    const { distances, liens } = dependants(model, valeur);
    // Le premier fichier atteint dans chaque bâtiment est le plus proche de la source.
    const batiments = new Map();
    for (const [id, distance] of distances) {
      const b = model.origine?.vers.get(id) ?? id;
      if (!batiments.has(b)) batiments.set(b, distance);
    }
    return { allume: (e) => batiments.has(e.id), indirect: (e) => batiments.get(e.id) > 1, garde: busPortant(model, (l) => liens.has(l)) };
  }
  if (type === 'liens') {
    const { origine } = model, batiment = origine?.vers.get(valeur) ?? valeur;
    const touche = (l) => l.from === valeur || l.to === valeur, garde = batiment === valeur ? touche : busPortant(model, touche);
    const ids = new Set([batiment]);
    for (const l of model.links || []) if (garde(l)) ids.add(l.from).add(l.to);
    return { allume: (e) => ids.has(e.id), garde };
  }
  if (LISTES[type]) {
    const ids = LISTES[type](model, valeur);
    return { allume: (e) => (e.membres ? e.membres.some((m) => ids.has(m.id)) : ids.has(e.id)), garde: type === 'boucles' ? busPortant(model, lienDeBoucle(ids)) : () => false };
  }
  const cle = CHAMPS[type], coeur = coeurDe(model);
  const allume = (e) => e[cle] === valeur || (type === 'couche' ? e.id === coeur?.id : e.layer === 'interface');
  if (type === 'genre') return { allume, garde: () => true };
  const dedans = new Set((model.elements || []).filter((e) => e[cle] === valeur).map((e) => e.id));
  return { allume, garde: (l) => dedans.has(l.from) || dedans.has(l.to) };
}

// Le cœur, repère de la ville, ne se masque jamais, quel que soit son genre.
const coeurDe = (model) => (model.elements || []).find((e) => e.layer === 'interface');

// Rend { allume(element), garde(lien) }, ou null quand rien n'est à éteindre. masques : genres masqués ; leurs
// bâtiments s'éteignent, et tout bus qui en touche un avec eux.
export function appliquer(model, filtre, masques = new Set()) {
  const choix = choisir(model, filtre);
  if (!masques.size) return choix;
  const coeur = coeurDe(model), caches = new Set((model.elements || []).filter((e) => e !== coeur && masques.has(e.kind)).map((e) => e.id));
  return {
    ...(choix?.indirect && { indirect: choix.indirect }),
    allume: (e) => !caches.has(e.id) && (!choix || choix.allume(e)),
    garde: (l) => !caches.has(l.from) && !caches.has(l.to) && (!choix || choix.garde(l)),
  };
}

// Genres masqués qui restent possibles avec ce filtre. Ce qu'on isole doit se voir : si tout ce que le filtre garde
// est masqué (ou, pour « liens », le bâtiment dont on isole les liens), ses genres se réaffichent. Sinon rend
// l'ensemble reçu, le même objet.
export function accorder(model, filtre, masques) {
  if (!filtre || !masques.size) return masques;
  // Pas tout ce qui reste allumé : la couche interface, simple repère d'un genre ou d'un module, ne compte pas.
  const { type, valeur } = filtre, coeur = coeurDe(model);
  const vise = type === 'liens' || type === 'dependants' ? ((id) => (e) => e.id === id)(model.origine?.vers.get(valeur) ?? valeur)
    : LISTES[type] ? choisir(model, filtre).allume
      : (e) => e[CHAMPS[type]] === valeur;
  const voulus = (model.elements || []).filter((e) => e !== coeur && vise(e));
  if (!voulus.length || voulus.some((e) => !masques.has(e.kind))) return masques;
  const genres = new Set(voulus.map((e) => e.kind));
  return new Set([...masques].filter((g) => !genres.has(g)));
}
