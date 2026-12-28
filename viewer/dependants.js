// De fichier à fichier : l'appelant dépend aussi du serveur qu'il interroge. Les requêtes SQL
// et les clés étrangères désignent des tables, pas les fichiers qui les déclarent.
import { retoursDe } from './boucles.js';

const suivis = new Set(['import', 'include', 'call', 'path', 'http']);

// Le graphe reste fixe entre deux analyses. Ne pas le reconstruire à chaque ouverture de fiche.
const index = new WeakMap();
function indexer(model) {
  if (index.has(model)) return index.get(model);
  const { elements = [], links = [] } = model;
  const entrants = new Map(), tests = new Set();
  for (const e of elements) {
    if (!e || e.kind === 'table') continue;
    entrants.set(e.id, []);
    if ((e.role ?? e).kind === 'test') tests.add(e.id);
  }
  for (const l of links) {
    if (!l || l.from === l.to || !entrants.has(l.from) || !entrants.has(l.to)) continue;
    if (suivis.has(l.kind)) entrants.get(l.to).push([l.from, l]);
    if (Object.keys(retoursDe(l)).some((k) => suivis.has(k))) entrants.get(l.from).push([l.to, l]);
  }
  const resultat = { entrants, tests };
  index.set(model, resultat);
  return resultat;
}

// Parcours en largeur avant regroupement : partager un bâtiment ne crée aucune dépendance.
// La distance minimale de la source est zéro, même si une boucle y revient.
export function dependants(model, source) {
  const { entrants, tests } = indexer(model.origine ?? model);
  const distances = new Map(), liens = new Set();
  if (entrants.has(source)) distances.set(source, 0);
  let nbTests = 0, fichiers = 0;
  for (const [id, distance] of distances) {
    for (const [autre, lien] of entrants.get(id)) {
      liens.add(lien);
      if (distances.has(autre)) continue;
      distances.set(autre, distance + 1);
      if (tests.has(autre)) nbTests++;
      else fichiers++;
    }
  }
  return { distances, liens, fichiers, tests: nbTests };
}
