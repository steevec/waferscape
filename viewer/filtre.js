// Ce qui reste allumé quand on isole une partie de la ville : un genre (légende), un module (son nom au
// bord du wafer) ou les liens d'un bâtiment (sa fiche). Un seul filtre à la fois.
// Sans DOM ni three.js : tout se calcule et se teste hors navigateur (scripts/filtre.test.js).

// filtre : null, ou { type: 'genre' | 'module' | 'liens', valeur } (valeur : genre, module, id d'élément).
export const memeFiltre = (a, b) => a?.type === b?.type && a?.valeur === b?.valeur;

// Rend { allume(element), garde(lien) }, ou null sans filtre.
//   genre  : ses bâtiments ; tous les bus restent.
//   module : ses bâtiments, et les bus qui y entrent, en sortent ou le parcourent.
//   liens  : le bâtiment, ses voisins directs dans les deux sens, et les seuls bus qui le touchent.
// Le cœur reste allumé comme repère, sauf pour les liens : il y dirait un lien qui n'existe pas.
export function appliquer(model, filtre) {
  if (!filtre) return null;
  const { type, valeur } = filtre;
  if (type === 'liens') {
    const garde = (l) => l.from === valeur || l.to === valeur;
    const ids = new Set([valeur]);
    for (const l of model.links || []) if (garde(l)) ids.add(l.from).add(l.to);
    return { allume: (e) => ids.has(e.id), garde };
  }
  const cle = type === 'module' ? 'module' : 'kind';
  const allume = (e) => e[cle] === valeur || e.layer === 'interface';
  if (type === 'genre') return { allume, garde: () => true };
  const dedans = new Set((model.elements || []).filter((e) => e.module === valeur).map((e) => e.id));
  return { allume, garde: (l) => dedans.has(l.from) || dedans.has(l.to) };
}
