// « Par où commencer » : les fichiers à regarder d'abord dans un projet inconnu, montrés sous la recherche vide.
// Sans DOM ni three.js : se calcule et se teste hors navigateur (scripts/departs.test.js).
//
// Quatre classements, chacun sur une mesure que la fiche affiche déjà ; pas de note globale, qui mélangerait des
// grandeurs sans rapport. Les tests et les tables n'y sont pas, mais un test qui utilise un fichier compte parmi
// ceux qui l'utilisent, comme dans la fiche.

import { retoursDe } from './boucles.js';

// Rend { utilises, modifies, complexes, longs } : au plus `max` { id, nom, chemin, valeur } chacun, du plus fort au plus faible,
// à égalité par chemin. Une valeur nulle ou absente ne classe pas : un projet sans lien a `utilises` vide,
// un projet sans git ou sans historique a `modifies` vide.
// Lu sur les fichiers d'avant le regroupement : un bâtiment regroupé n'est pas un fichier à ouvrir.
// `utilises` compte des fichiers distincts : importer et appeler le même fichier ne compte qu'une fois.
export function departs(model, max = 5) {
  const { elements, links } = model?.origine ?? model ?? {};
  const presents = (elements || []).filter((e) => e && typeof e === 'object');
  const utilisateurs = new Map(presents.map((e) => [e.id, new Set()]));
  for (const l of links || []) {
    if (!l || l.from === l.to || !utilisateurs.has(l.from) || !utilisateurs.has(l.to)) continue;
    utilisateurs.get(l.to).add(l.from);
    // Deux fichiers qui s'importent l'un l'autre n'ont qu'un lien : chacun utilise l'autre.
    if (Object.keys(retoursDe(l)).length) utilisateurs.get(l.from).add(l.to);
  }
  const fichiers = presents.filter((e) => !['test', 'table'].includes(e.role?.kind ?? e.kind));
  const classer = (mesure) => fichiers
    .map((e) => ({ id: e.id, nom: String(e.name || e.id || ''), chemin: String(e.path || ''), valeur: mesure(e) }))
    .filter((f) => Number.isFinite(f.valeur) && f.valeur > 0)
    .sort((a, b) => b.valeur - a.valeur || (a.chemin < b.chemin ? -1 : a.chemin > b.chemin ? 1 : 0))
    .slice(0, max);
  return { utilises: classer((e) => utilisateurs.get(e.id).size), modifies: classer((e) => e.commits), complexes: classer((e) => e.complexity), longs: classer((e) => e.lines) };
}
