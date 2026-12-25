// Éclat des liens d'import. Sur un projet fait presque uniquement d'imports (470 liens sur 471 sur l'un des projets
// mesurés le 25/12/2026), tous les bus brillaient à pleine force et les rues devenaient une nappe unie. Quand les
// imports dominent, ils baissent ; les plus chargés gardent leur lumière. Les autres natures de lien ne bougent pas.
const PLANCHER = 0.25;
// Peu de paliers : la ville fond un maillage par couleur et par palier (city.js, tracerBus).
const PALIERS = 4;
const rampe = (x, bas, haut) => Math.max(0, Math.min(1, (x - bas) / (haut - bas)));

// Pose `activite` et `eclat` sur chaque bus.
// Activité entre 0 et 1, logarithmique : 0 pour une seule référence, 1 pour le bus le plus chargé. Tous égaux
// (démo sans `refs`, ou une référence partout) : activité moyenne partout.
// Éclat entre 0,25 et 1 : 1 partout tant que les imports sont minoritaires ou peu nombreux.
export function poserEclat(flux) {
  const refsMax = flux.reduce((m, f) => Math.max(m, f.refs), 1);
  const imports = flux.filter((f) => f.kind === 'import').length;
  const nappe = rampe(imports / Math.max(1, flux.length), 0.5, 0.8) * rampe(imports, 30, 150);
  for (const f of flux) {
    f.activite = refsMax > 1 ? Math.log(f.refs) / Math.log(refsMax) : 0.5;
    const charge = refsMax > 1 ? f.activite : 0;
    const eclat = f.kind === 'import' ? 1 - nappe * (1 - PLANCHER) * (1 - charge) : 1;
    f.eclat = Math.round(eclat * PALIERS) / PALIERS;
  }
  return flux;
}
