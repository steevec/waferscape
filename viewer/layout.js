// Disposition radiale : l'interface au centre, puis un anneau par couche (front, serveur, données,
// base). Chaque module du projet occupe un secteur angulaire qui traverse tous les anneaux : son
// front, son serveur et ses tables restent alignés sur le même rayon.
//
// Repère : y vers le haut, un point (r, θ) du disque vaut x = r·cos θ, z = −r·sin θ, et un bâtiment
// tourné de θ autour de y regarde vers l'extérieur (sa face +x pointe à l'opposé du centre).
export const RING_LAYERS = ['front', 'server', 'data', 'database'];

// Côté de l'emprise au sol d'un élément.
export function footprint(e) {
  if (e.kind === 'table') return 2.1 + (e.features.columns || 8) * 0.11;
  if (e.kind === 'page' || e.kind === 'class') return Math.min(9, 2.2 + Math.sqrt(e.lines) * 0.19);
  if (e.kind === 'routes' || e.kind === 'test') return 2.4 + Math.sqrt(e.lines) * 0.05;
  return Math.min(6.5, 1.6 + Math.sqrt(e.lines) * 0.13);
}

export function layoutRadial(model) {
  const core = model.elements.find((e) => e.layer === 'interface');
  const R0 = core ? 13 + core.complexity * 6 : 8;
  const ROAD = 3.6, AVENUE = 2.4, PAD = 0.7;
  const modules = model.modules.slice();
  const items = model.elements.filter((e) => e.layer !== 'interface').map((e) => ({ e, s: footprint(e) }));

  // Poids angulaire d'un module = emprise totale de ses éléments, tous anneaux confondus.
  const poids = new Map(modules.map((m) => [m, 0]));
  for (const it of items) poids.set(it.e.module, (poids.get(it.e.module) || 0) + (it.s + PAD) ** 2);
  const total = [...poids.values()].reduce((a, b) => a + b, 0);
  const sectors = []; let t = 0;
  for (const m of modules) { const span = (poids.get(m) / total) * Math.PI * 2; sectors.push({ module: m, t0: t, t1: t + span }); t += span; }
  const sectorOf = new Map(sectors.map((s) => [s.module, s]));

  // Chaque anneau est rempli secteur par secteur, en rangées concentriques (rangement en étagères
  // dans le repère déroulé arc × rayon) ; sa profondeur est celle du secteur le plus chargé.
  const rings = []; const placed = [];
  let Ra = R0 + ROAD;
  for (const layer of RING_LAYERS) {
    const dans = items.filter((it) => it.e.layer === layer);
    if (!dans.length) continue;
    let profondeur = 0; const parSecteur = [];
    for (const sec of sectors) {
      const lot = dans.filter((it) => it.e.module === sec.module).sort((a, b) => b.s - a.s);
      if (!lot.length) continue;
      let r = Ra, rangee = [], hauteurRangee = 0, u = 0;
      const largeur = (rr) => (sec.t1 - sec.t0) * rr - AVENUE;
      const poser = () => {
        const rr = r + hauteurRangee / 2, libre = largeur(r) - u; // centrer la rangée dans son arc
        for (const p of rangee) { p.r = rr; p.theta = sec.t0 + (AVENUE / 2 + p.u + libre / 2) / rr; }
        r += hauteurRangee + PAD; rangee = []; hauteurRangee = 0; u = 0;
      };
      for (const it of lot) {
        const w = it.s + PAD;
        if (u + w > largeur(r) && rangee.length) poser();
        const p = { e: it.e, s: it.s, u: u + w / 2 - PAD / 2 };
        rangee.push(p); placed.push(p); u += w; hauteurRangee = Math.max(hauteurRangee, it.s);
      }
      if (rangee.length) poser();
      profondeur = Math.max(profondeur, r - Ra);
      parSecteur.push(sec.module);
    }
    rings.push({ layer, Ra, Rb: Ra + profondeur });
    Ra += profondeur + ROAD;
  }
  for (const p of placed) { p.x = p.r * Math.cos(p.theta); p.z = -p.r * Math.sin(p.theta); }
  const Rmax = rings.length ? rings[rings.length - 1].Rb : R0;
  return { R0, ROAD, AVENUE, rings, sectors, sectorOf, placed, Rmax, core };
}
