// Le plafond de liens dessinés (`maxLinks` du .waferscape.json, porté par le modèle).
// Il se prend APRÈS le regroupement (regroupement.js), sur ce que la ville dessine : posé avant, sur
// les liens entre fichiers, il ôtait plus de la moitié des liaisons entre bâtiments (mesuré le
// 23/12/2026 : kanboard 759 au lieu de 1 287). La fiche, le filtre et le rempart lisent la liste entière.
// Sans DOM ni three.js : l'analyseur s'en sert aussi, pour annoncer le nombre exact de liens non dessinés.

export const NATURES = ['include', 'import', 'http', 'call', 'path', 'sql', 'fk'];
// Poids d'une nature quand le plafond oblige à choisir.
const POIDS = { include: 6, import: 5, http: 4, call: 3, path: 2, sql: 2, fk: 1 };

// Rend les liens à dessiner, dans l'ordre du modèle : la liste d'origine quand elle tient sous le plafond
// (ou que le modèle n'en porte pas : la démo).
export function liensDessines(model) {
  const liens = Array.isArray(model.links) ? model.links : [], max = model.maxLinks;
  if (!Number.isInteger(max) || max < 0 || liens.length <= max) return liens;
  const rang = new Map(), parId = new Map();
  (model.elements || []).forEach((e, i) => { if (e) { rang.set(e.id, i); parId.set(e.id, e); } });
  const importance = (l) => {
    const de = parId.get(l.from), vers = parId.get(l.to);
    return (POIDS[l.kind] || 0) + (de?.module !== vers?.module ? 3 : 0) + (de?.layer !== vers?.layer ? 1 : 0);
  };
  // Chaque nature garde sa part : on les sert tour à tour, chacune dans son ordre d'importance (à égalité,
  // la liaison qui réunit le plus de liens d'abord). Un classement unique éliminait d'abord les liens sql et
  // fk, les plus légers : la base se retrouvait sans aucun tuyau (mesuré sur deux projets publics le 16/12/2026).
  const natures = [...new Set([...NATURES, ...liens.map((l) => l.kind)])];
  const tas = natures.map((kind) => liens.filter((l) => l.kind === kind)
    .map((l) => ({ l, poids: importance(l), de: rang.get(l.from), vers: rang.get(l.to) }))
    .sort((a, b) => b.poids - a.poids || (b.l.n || 1) - (a.l.n || 1) || a.de - b.de || a.vers - b.vers));
  const gardes = new Set();
  for (let tour = 0; gardes.size < max; tour++) {
    for (const t of tas) if (tour < t.length && gardes.size < max) gardes.add(t[tour].l);
  }
  return liens.filter((l) => gardes.has(l));
}
