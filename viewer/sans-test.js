// Fichiers de code qu'aucun test n'importe, même indirectement : ni un test, ni un fichier qu'un test atteint.
// Sans DOM ni three.js : se calcule et se teste hors navigateur (scripts/sans-test.test.js).
//
// Lecture statique des liens, pas une couverture : un fichier atteint n'est pas forcément vérifié, et un test qui passe
// par le réseau, un navigateur ou un chargement dynamique ne laisse pas de lien. Les textes disent « importe », jamais « couvert ».
import { retoursDe } from './boucles.js';

// Un test tient un fichier en l'important, en l'incluant, en l'appelant ou en le lançant par son chemin. Une requête HTTP
// ou SQL et une clé étrangère ne disent pas que le code du bout s'exécute dans le test.
const SUIVIS = new Set(['import', 'include', 'call', 'path']);
// Ce qu'on n'attend pas d'un test qu'il importe : feuilles de style, couche interface (pages HTML, écrans) et base de données
// (tables, schémas, fichiers SQL). Un script du front classé « page » (viewer/main.js ici) reste du code. Un serveur placé au cœur compte pour ce qu'il est : `role`.
const estCode = (e) => {
  const { kind, layer } = e.role ?? e;
  return !['test', 'style', 'table'].includes(kind) && layer !== 'interface' && layer !== 'database';
};

// Rend un Set d'ids, dans l'ordre du modèle. Lu sur les liens d'avant le regroupement et d'avant le plafond de dessin
// (plafond.js). Vide sans aucun test, et aussi quand les tests n'atteignent aucun code (la démo) : leurs liens échappent
// alors à l'analyse, et tout le projet s'afficherait à tort.
export function sansTest(model) {
  const { elements, links } = model.origine ?? model;
  const presents = (elements || []).filter((e) => e && typeof e === 'object'), voisins = new Map(presents.map((e) => [e.id, []]));
  for (const l of links || []) {
    if (!l || !voisins.has(l.from) || !voisins.has(l.to)) continue;
    if (SUIVIS.has(l.kind)) voisins.get(l.from).push(l.to);
    if (Object.keys(retoursDe(l)).length) voisins.get(l.to).push(l.from);
  }
  // Un Set parcouru pendant qu'il grandit : chaque fichier atteint y passe une fois.
  const atteints = new Set(presents.filter((e) => (e.role ?? e).kind === 'test').map((e) => e.id));
  for (const id of atteints) for (const v of voisins.get(id)) atteints.add(v);
  const code = presents.filter(estCode);
  return new Set(code.some((e) => atteints.has(e.id)) ? code.filter((e) => !atteints.has(e.id)).map((e) => e.id) : []);
}
