// Ce qui reste allumé quand on isole une partie de la ville : un genre ou ce qui n'a aucun lien
// (légende), un module (son nom au bord du wafer) ou les liens d'un bâtiment (sa fiche). Un seul filtre à la fois.
// Sans DOM ni three.js : tout se calcule et se teste hors navigateur (scripts/filtre.test.js).

// filtre : null, ou { type: 'genre' | 'module' | 'liens' | 'sans-lien', valeur } (valeur : genre, module, id
// d'élément ; null pour « sans-lien »).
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

// Rend { allume(element), garde(lien) }, ou null sans filtre.
//   genre  : ses bâtiments ; tous les bus restent.
//   module : ses bâtiments, et les bus qui y entrent, en sortent ou le parcourent.
//   liens  : le bâtiment, ses voisins directs dans les deux sens, et les seuls bus qui le touchent. Pour un
//            fichier d'un bâtiment regroupé : son bâtiment, et les seuls bus qui portent un lien de ce fichier.
//   sans-lien : les bâtiments sans lien, ou qui regroupent au moins un fichier sans lien ; aucun bus.
// Le cœur reste allumé comme repère, sauf pour ces deux derniers, où il dirait un lien, ou une absence de lien,
// qui n'existe pas.
export function appliquer(model, filtre) {
  if (!filtre) return null;
  const { type, valeur } = filtre;
  if (type === 'liens') {
    const { origine } = model, batiment = origine?.vers.get(valeur) ?? valeur;
    let garde = (l) => l.from === valeur || l.to === valeur;
    if (batiment !== valeur) {
      const cle = (from, to, kind) => from + '\u0000' + to + '\u0000' + kind;
      const bus = new Set(origine.links.filter(garde).map((l) => cle(origine.vers.get(l.from), origine.vers.get(l.to), l.kind)));
      garde = (l) => bus.has(cle(l.from, l.to, l.kind));
    }
    const ids = new Set([batiment]);
    for (const l of model.links || []) if (garde(l)) ids.add(l.from).add(l.to);
    return { allume: (e) => ids.has(e.id), garde };
  }
  if (type === 'sans-lien') {
    const isoles = sansLien(model);
    return { allume: (e) => (e.membres ? e.membres.some((m) => isoles.has(m.id)) : isoles.has(e.id)), garde: () => false };
  }
  const cle = type === 'module' ? 'module' : 'kind';
  const allume = (e) => e[cle] === valeur || e.layer === 'interface';
  if (type === 'genre') return { allume, garde: () => true };
  const dedans = new Set((model.elements || []).filter((e) => e.module === valeur).map((e) => e.id));
  return { allume, garde: (l) => dedans.has(l.from) || dedans.has(l.to) };
}
