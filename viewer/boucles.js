// Fichiers qui dépendent les uns des autres en boucle : a importe b, qui importe c, qui importe a.
// Sans DOM ni three.js : se calcule et se teste hors navigateur (scripts/boucles.test.js).
//
// Une boucle est un fait à regarder, pas une erreur : le modèle ne distingue ni un import différé (import() ou
// require dans une fonction), ni un import de types, effacé à l'exécution. Les textes affichés le disent. Mesuré sur Nexa
// le 25/12/2026 : 65 des 88 liens internes à ses trois boucles sont différés, et aucune boucle ne reste sans eux.

// Seuls ces liens font une dépendance entre fichiers : une requête HTTP ou SQL et une clé étrangère n'en sont pas.
const DEPENDANCES = new Set(['import', 'include']);

// Rend une Map : id de fichier → les ids de sa boucle, lui compris, dans l'ordre du modèle (le même tableau pour tous
// ses membres). Un fichier hors de toute boucle n'y est pas. « Boucle » : le plus grand groupe où chaque fichier
// mène à tous les autres (composante fortement connexe) ; il peut réunir plusieurs cycles qui se touchent.
// Lue sur les liens d'avant le regroupement : deux bâtiments peuvent se répondre sans qu'aucun fichier ne boucle.
// Algorithme de Tarjan, avec sa propre pile d'appels : une chaîne de milliers d'imports ferait déborder la récursion.
export function boucles(model) {
  const { elements, links } = model.origine ?? model;
  const ids = (elements || []).filter((e) => e && typeof e === 'object').map((e) => e.id), voisins = new Map(ids.map((id) => [id, []]));
  for (const l of links || []) if (l && DEPENDANCES.has(l.kind) && l.from !== l.to && voisins.has(l.to)) voisins.get(l.from)?.push(l.to);
  const rang = new Map(), bas = new Map(), pile = [], empiles = new Set(), groupeDe = new Map(), appels = [];
  const entrer = (id) => { rang.set(id, rang.size); bas.set(id, rang.get(id)); pile.push(id); empiles.add(id); appels.push({ id, suivant: 0 }); };
  for (const depart of ids) {
    if (rang.has(depart)) continue;
    entrer(depart);
    while (appels.length) {
      const appel = appels[appels.length - 1], { id } = appel, liste = voisins.get(id);
      if (appel.suivant < liste.length) {
        const v = liste[appel.suivant++];
        if (!rang.has(v)) entrer(v);
        else if (empiles.has(v)) bas.set(id, Math.min(bas.get(id), rang.get(v)));
        continue;
      }
      appels.pop();
      const parent = appels[appels.length - 1]?.id;
      if (parent !== undefined) bas.set(parent, Math.min(bas.get(parent), bas.get(id)));
      if (bas.get(id) !== rang.get(id)) continue;
      const groupe = pile.splice(pile.lastIndexOf(id));
      for (const x of groupe) { empiles.delete(x); if (groupe.length > 1) groupeDe.set(x, groupe); }
    }
  }
  // Remis dans l'ordre du modèle : celui de Tarjan dépend du point de départ.
  const ranges = new Map(), rendu = new Map();
  for (const id of ids) {
    const groupe = groupeDe.get(id);
    if (!groupe) continue;
    if (!ranges.has(groupe)) ranges.set(groupe, []);
    ranges.get(groupe).push(id); rendu.set(id, ranges.get(groupe));
  }
  return rendu;
}

// Vrai pour un lien d'import ou d'inclusion dont les deux bouts sont dans la même boucle.
export const lienDeBoucle = (groupes) => (l) => DEPENDANCES.has(l.kind) && l.from !== l.to && groupes.has(l.from) && groupes.get(l.from) === groupes.get(l.to);
