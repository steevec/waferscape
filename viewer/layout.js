// Disposition radiale : l'interface au centre, puis un anneau par couche (front, serveur, données,
// base). Chaque module du projet occupe un secteur angulaire qui traverse tous les anneaux : son
// front, son serveur et ses tables restent alignés sur le même rayon.
//
// Repère : y vers le haut, un point (r, θ) du disque vaut x = r·cos θ, z = −r·sin θ, et un bâtiment
// tourné de θ autour de y regarde vers l'extérieur (sa face +x pointe à l'opposé du centre).
export const RING_LAYERS = ['front', 'server', 'data', 'database'];

// Un élément incomplet reste affichable : trait non numérique ou négatif retiré, `lines` absent -> 0,
// `complexity` absente -> 0.5 (bâtiment à demi chargé), module et couche absents nommés. Rendu tel
// quel s'il est déjà complet (même objet) ; rendu null si l'entrée n'est pas un élément.
export function completer(e) {
  if (!e || typeof e !== 'object') return null;
  const brut = e.features && typeof e.features === 'object' ? Object.entries(e.features) : [];
  const traits = Object.fromEntries(brut.filter(([, v]) => Number.isFinite(v) && v >= 0));
  const nombre = (v, def) => (Number.isFinite(v) && v >= 0 ? v : def);
  const c = { ...e, features: traits, id: e.id ?? '', lines: nombre(e.lines, 0), complexity: nombre(e.complexity, 0.5), module: e.module || 'sans module', layer: e.layer || 'sans couche' };
  return ['features', 'id', 'lines', 'complexity', 'module', 'layer'].every((k) => c[k] === e[k]) ? e : c;
}

// Côté de l'emprise au sol d'un élément.
// Un bâtiment regroupé (regroupement.js, `membres`) grandit avec la somme de ses lignes (ou de ses
// colonnes) jusqu'à PLAFOND_GROUPE : un gros projet montre des blocs plus imposants qu'un fichier seul.
export const PLAFOND_GROUPE = 13;
export function footprint(e) {
  if (Array.isArray(e.membres)) return Math.min(PLAFOND_GROUPE, 2.6 + Math.sqrt(e.lines) * 0.16);
  if (e.kind === 'table') return 2.1 + (e.features.columns || 8) * 0.11;
  if (e.kind === 'page' || e.kind === 'class') return Math.min(9, 2.2 + Math.sqrt(e.lines) * 0.19);
  if (e.kind === 'routes' || e.kind === 'test') return 2.4 + Math.sqrt(e.lines) * 0.05;
  return Math.min(6.5, 1.6 + Math.sqrt(e.lines) * 0.13);
}

export function layoutRadial(model) {
  const elements = [], ignores = [];
  (Array.isArray(model.elements) ? model.elements : []).forEach((e, i) => {
    const c = completer(e);
    if (c) elements.push(c); else ignores.push(`l'entrée n°${i + 1} n'est pas un élément`);
  });
  // Cœur : la première interface ; les suivantes ont leur anneau, juste autour du cœur.
  const core = elements.find((e) => e.layer === 'interface');
  const ROAD = 3.6, AVENUE = 2.4, PAD = 0.7;
  const items = elements.filter((e) => e !== core).map((e) => ({ e, s: footprint(e) }));
  // Tout module porté par un élément a son secteur, même absent de `modules`.
  const modules = [...new Set([...(Array.isArray(model.modules) ? model.modules : []), ...items.map((it) => it.e.module)])];

  // Poids angulaire d'un module = emprise totale de ses éléments, tous anneaux confondus.
  const poids = new Map(modules.map((m) => [m, 0]));
  for (const it of items) poids.set(it.e.module, (poids.get(it.e.module) || 0) + (it.s + PAD) ** 2);
  const plusGros = new Map(modules.map((m) => [m, 0]));
  for (const it of items) plusGros.set(it.e.module, Math.max(plusGros.get(it.e.module), it.s));

  // Cœur : la première interface ; les suivantes ont leur anneau, juste autour du cœur.
  // Sa part du poids ne suffit pas à un secteur peu chargé : au bord du cœur, un secteur étroit fait
  // moins large que l'avenue et son plus gros bâtiment passe dessus. Le cœur grandit donc avec le
  // nombre de modules, jusqu'à ce que l'angle minimal de chaque secteur tienne dans les trois quarts
  // du cercle (mesuré le 16/12/2026 : 80 modules de 6 éléments faisaient 463 paires de bâtiments
  // recouverts ; avec cette règle, zéro).
  const sommeAngles = [...plusGros.values()].reduce((a, s) => a + s + AVENUE + PAD, 0);
  const R0 = Math.max(core ? 13 + core.complexity * 6 : 8, sommeAngles / (Math.PI * 2 * 0.75) - ROAD);
  // Angle dont un secteur a besoin au bord du premier anneau : son plus gros bâtiment, l'avenue et l'écart.
  const besoin = (m) => (plusGros.get(m) + AVENUE + PAD) / (R0 + ROAD);

  // Chaque secteur reçoit sa part du poids, sans descendre sous l'angle dont il a besoin ; ce que
  // prennent en plus les secteurs trop serrés est retiré aux autres, au prorata de leur poids.
  const span = new Map(); const libre = new Set(modules.filter((m) => poids.get(m) > 0)); let reste = Math.PI * 2;
  while (libre.size) {
    const somme = [...libre].reduce((a, m) => a + poids.get(m), 0);
    const serres = [...libre].filter((m) => besoin(m) > (reste * poids.get(m)) / somme);
    if (!serres.length) { for (const m of libre) span.set(m, (reste * poids.get(m)) / somme); break; }
    for (const m of serres) { span.set(m, besoin(m)); reste -= besoin(m); libre.delete(m); }
  }
  const sectors = []; let t = 0;
  for (const m of modules) { const s = span.get(m) || 0; sectors.push({ module: m, t0: t, t1: t + s }); t += s; }

  // Ordre des anneaux : celui déclaré par le modèle, sinon l'ordre de référence. Les interfaces
  // surnuméraires viennent en premier ; une couche inconnue (absente de la déclaration) est ajoutée
  // à la suite, dans son ordre d'apparition : aucun élément n'est laissé de côté.
  const declarees = Array.isArray(model.layers) ? model.layers : RING_LAYERS;
  const couches = [...new Set(items.map((it) => it.e.layer))];
  const ordre = [...new Set([...couches.filter((l) => l === 'interface'), ...declarees, ...couches])];

  // Chaque anneau est rempli secteur par secteur, en rangées concentriques (rangement en étagères
  // dans le repère déroulé arc × rayon) ; sa profondeur est celle du secteur le plus chargé.
  const rings = []; const placed = [];
  let Ra = R0 + ROAD;
  for (const layer of ordre) {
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
  // Filet : tout élément que la disposition n'a pas placé (ni en bâtiment, ni en cœur) est nommé,
  // pour que la visionneuse le dise au lieu de le perdre en silence.
  const poses = new Set(placed.map((p) => p.e)); if (core) poses.add(core);
  for (const e of elements) if (!poses.has(e)) ignores.push(e.name || e.id || e.kind || 'élément sans nom');
  return { R0, ROAD, AVENUE, rings, sectors, placed, ignores, Rmax, core };
}
