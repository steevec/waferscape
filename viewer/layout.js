import { texte } from './langue.js';

// Disposition radiale : l'interface au centre, puis un anneau par couche (front, serveur, données,
// base). Chaque module du projet occupe un secteur angulaire qui traverse tous les anneaux : son
// front, son serveur et ses tables restent alignés sur le même rayon. Dans un anneau où un module n'a
// rien, son angle est prêté à ses deux voisins (voir `preter`) : chaque module garde son secteur dans
// tous ses anneaux, mais ses voisins débordent sur le trou au lieu de laisser une plaque vide.
//
// Repère : y vers le haut, un point (r, θ) du disque vaut x = r·cos θ, z = −r·sin θ, et un bâtiment
// tourné de θ autour de y regarde vers l'extérieur (sa face +x pointe à l'opposé du centre).
export const RING_LAYERS = ['front', 'server', 'data', 'database'];

// Couches de la ville, du cœur vers le bord, pour la légende : [{ layer, Ra, Rb, nombre }], fichiers comptés
// dans les bâtiments regroupés. Le cœur et l'anneau des autres pages, s'il existe, ne font qu'une couche. Un seul
// fichier au cœur peut n'être qu'un point d'entrée d'une autre couche (`role`, analyzer/model.js) : `entree` le dit.
export function couchesDe({ R0, core, rings }, elements) {
  const nombres = new Map(), pages = elements.filter((e) => e?.layer === 'interface');
  for (const e of elements) if (e) nombres.set(e.layer, (nombres.get(e.layer) || 0) + (e.membres?.length || 1));
  const zones = rings.map(({ layer, Ra, Rb }) => ({ layer, Ra, Rb }));
  if (core) {
    if (zones[0]?.layer === 'interface') zones[0].Ra = 0;
    else zones.unshift({ layer: 'interface', Ra: 0, Rb: R0, ...(pages.every((e) => e.role) && { entree: true }) });
  }
  return zones.filter((z) => nombres.has(z.layer)).map((z) => ({ ...z, nombre: nombres.get(z.layer) }));
}

// Un élément incomplet reste affichable : trait non numérique ou négatif retiré, `lines` absent -> 0,
// `complexity` absente -> 0.5 (bâtiment à demi chargé), module et couche absents nommés. Rendu tel
// quel s'il est déjà complet (même objet) ; rendu null si l'entrée n'est pas un élément.
export function completer(e) {
  if (!e || typeof e !== 'object') return null;
  const brut = e.features && typeof e.features === 'object' ? Object.entries(e.features) : [];
  const traits = Object.fromEntries(brut.filter(([, v]) => Number.isFinite(v) && v >= 0));
  const nombre = (v, def) => (Number.isFinite(v) && v >= 0 ? v : def);
  const c = { ...e, features: traits, id: e.id ?? '', lines: nombre(e.lines, 0), complexity: nombre(e.complexity, 0.5), module: e.module || texte('no module', 'sans module'), layer: e.layer || texte('no layer', 'sans couche') };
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

// Une fois le disque choisi, partager la profondeur libre entre les rangées du quartier.
// Le bord intérieur donne la largeur d'arc la plus courte. Au bord extérieur, c'est le
// coin du carré qui doit tenir : hypot(r + côté, côté / 2) <= limite.
function remplirQuartier(rangees, g, sec, avenue, pad) {
  const profondeur = rangees.reduce((d, ligne) => d + ligne[0].s + pad, 0);
  const facteur = (g.Rb - g.Ra) / profondeur;
  let debut = g.Ra;
  for (const ligne of rangees) {
    const fin = debut + (ligne[0].s + pad) * facteur;
    const r = debut + pad / 4, limite = fin - pad / 4;
    const coteMax = (Math.sqrt(5 * limite ** 2 - r ** 2) - 2 * r) / 2.5;
    const largeur = (sec.t1 - sec.t0) * r - avenue;
    const somme = ligne.reduce((a, p) => a + p.s, 0);
    // Garder les différences de taille visibles, même sur une plaque presque vide.
    const zoom = Math.min(1.7, (largeur - ligne.length * pad) / somme);
    for (const p of ligne) p.s = Math.min(coteMax, p.s * zoom, p.e.membres ? PLAFOND_GROUPE : Infinity);
    const libre = largeur - ligne.reduce((a, p) => a + p.s, 0);
    const pas = libre / ligne.length;
    let u = (avenue + pas) / 2;
    for (const p of ligne) {
      // Centré dans la rangée, sauf si ses coins extérieurs sortaient de l'anneau : `coteMax` les fait
      // tenir pour un bâtiment posé au bord intérieur, et le centrage les poussait sur la route (jusqu'à
      // 0,26 unité, 137 petits projets tirés au hasard sur 2 000, le 23/12/2026).
      p.r = Math.min((debut + fin) / 2, Math.sqrt(g.Rb ** 2 - (p.s / 2) ** 2) - p.s / 2 - 1e-9);
      p.theta = sec.t0 + (u + p.s / 2) / r;
      u += p.s + pas;
    }
    debut = fin;
  }
}

export function layoutRadial(model) {
  const elements = [], ignores = [];
  (Array.isArray(model.elements) ? model.elements : []).forEach((e, i) => {
    const c = completer(e);
    if (c) elements.push(c); else ignores.push(texte(`Entry ${i + 1} is not an element`, `l'entrée n°${i + 1} n'est pas un élément`));
  });
  // Cœur : la première interface ; les suivantes ont leur anneau, juste autour du cœur.
  const core = elements.find((e) => e.layer === 'interface');
  const ROAD = 3.6, AVENUE = 2.4, PAD = 0.7;
  const items = elements.filter((e) => e !== core).map((e) => ({ e, s: footprint(e) }));
  // Tout module porté par un élément a son secteur, même absent de `modules`.
  const modules = [...new Set([...(Array.isArray(model.modules) ? model.modules : []), ...items.map((it) => it.e.module)])];

  // Ordre des anneaux : celui déclaré par le modèle, sinon l'ordre de référence. Les interfaces
  // surnuméraires viennent en premier ; une couche inconnue (absente de la déclaration) est ajoutée
  // à la suite, dans son ordre d'apparition : aucun élément n'est laissé de côté.
  const declarees = Array.isArray(model.layers) ? model.layers : RING_LAYERS;
  const couches = [...new Set(items.map((it) => it.e.layer))];
  const ordre = [...new Set([...couches.filter((l) => l === 'interface'), ...declarees, ...couches])].filter((l) => couches.includes(l));

  // Lots : les éléments d'un module dans un anneau, du plus large au plus étroit.
  const lots = new Map(modules.map((m) => [m, new Map()]));
  for (const it of items) {
    const parCouche = lots.get(it.e.module);
    if (!parCouche.has(it.e.layer)) parCouche.set(it.e.layer, []);
    parCouche.get(it.e.layer).push(it);
  }
  for (const parCouche of lots.values()) for (const lot of parCouche.values()) lot.sort((a, b) => b.s - a.s);

  // Poids angulaire d'un module. Chaque anneau prend la profondeur de son secteur le plus chargé :
  // avec un poids égal à l'emprise totale du module (avant le 17/12/2026), un module dont tout tient
  // dans une couche creusait cette couche, un autre en creusait une autre, les anneaux additionnaient
  // ces profondeurs et le wafer de kanboard restait vide à 90 %. On cherche plutôt des profondeurs
  // d'anneaux D (somme la plus petite) et un angle par secteur qui loge, dans chaque couche, l'emprise
  // du module : angle ∝ max sur les couches de emprise / D. Chaque secteur est tenu par une couche ;
  // à l'optimum, D d'une couche ∝ √(emprise des secteurs qu'elle tient). Quelques tours amortis y mènent.
  const emprise = (lot) => lot.reduce((a, it) => a + (it.s + PAD) ** 2, 0);
  const charge = new Map(modules.map((m) => [m, new Map([...lots.get(m)].map(([l, lot]) => [l, emprise(lot)]))]));
  let prof = new Map(ordre.map((l) => [l, modules.reduce((a, m) => a + (charge.get(m).get(l) || 0), 0)]));
  const tenue = (m) => { let best = null, v = 0; for (const [l, a] of charge.get(m)) if (a / prof.get(l) > v) { v = a / prof.get(l); best = l; } return best; };
  for (let k = 0; k < 30; k++) {
    const tenu = new Map(ordre.map((l) => [l, 0]));
    for (const m of modules) { const l = tenue(m); if (l) tenu.set(l, tenu.get(l) + charge.get(m).get(l)); }
    const somme = [...prof.values()].reduce((a, b) => a + b, 0), cible = [...tenu.values()].reduce((a, b) => a + Math.sqrt(b), 0);
    // Moyenne géométrique avec l'étape précédente ; une couche qui ne tient aucun secteur garde un plancher.
    prof = new Map(ordre.map((l) => [l, Math.sqrt(prof.get(l) * Math.max(somme * 0.02, (Math.sqrt(tenu.get(l)) / cible) * somme))]));
  }
  const equilibre = new Map(modules.map((m) => [m, Math.max(0, ...[...charge.get(m)].map(([l, a]) => a / prof.get(l)))]));
  // Répartition d'avant, gardée en candidate : sur un petit projet (la démo) elle reste la meilleure.
  // Additionnée dans l'ordre des éléments pour conserver les mêmes secteurs sur la démo.
  const total = new Map(modules.map((m) => [m, 0]));
  for (const it of items) total.set(it.e.module, total.get(it.e.module) + (it.s + PAD) ** 2);

  // Dispose tout pour un rayon de cœur R0 et des poids de secteurs, chaque anneau commençant
  // (estimation) au rayon `debut`.
  // Un secteur a besoin, dans chaque anneau, de l'angle de son plus gros bâtiment plus l'avenue et
  // l'écart, mesuré au bord intérieur de l'anneau. `debords` compte les bâtiments plus larges que leur
  // secteur à l'endroit où ils sont posés (ils passeraient sur l'avenue, voire sur le voisin).
  function disposer(R0, debut, poids, pret) {
    const besoin = new Map(modules.map((m) => [m, Math.max(0, ...[...lots.get(m)].map(([l, lot]) => (lot[0].s + AVENUE + PAD) / debut.get(l)))]));
    // Chaque secteur reçoit sa part du poids, sans descendre sous l'angle dont il a besoin ; ce que
    // prennent en plus les secteurs trop serrés est retiré aux autres, au prorata de leur poids. Si
    // les besoins dépassent le tour, ils sont réduits ensemble (il y aura des débords : R0 trop petit).
    const tour = [...besoin.values()].reduce((a, b) => a + b, 0), reduction = Math.min(1, (Math.PI * 2) / tour);
    const span = new Map(); const libre = new Set(modules.filter((m) => poids.get(m) > 0)); let reste = Math.PI * 2;
    while (libre.size) {
      const somme = [...libre].reduce((a, m) => a + poids.get(m), 0);
      const serres = [...libre].filter((m) => besoin.get(m) * reduction > (reste * poids.get(m)) / somme);
      if (!serres.length) { for (const m of libre) span.set(m, (reste * poids.get(m)) / somme); break; }
      for (const m of serres) { span.set(m, besoin.get(m) * reduction); reste -= besoin.get(m) * reduction; libre.delete(m); }
    }
    const sectors = []; let t = 0;
    for (const m of modules) { const s = span.get(m) || 0; sectors.push({ module: m, t0: t, t1: t + s }); t += s; }

    // Secteurs d'un anneau : ceux des modules qui y ont des éléments. Avec `pret`, le trou laissé par
    // les modules absents entre deux présents A et C est partagé entre eux, la frontière placée pour
    // égaliser emprise / angle des deux côtés (même profondeur estimée) ; un présent seul prend le tour.
    // Chaque secteur d'anneau contient le secteur du module : l'alignement radial est conservé.
    const preter = (layer) => {
      const pr = sectors.filter((s) => lots.get(s.module).has(layer) && s.t1 > s.t0);
      if (!pret || !pr.length) return pr.map((s) => ({ module: s.module, t0: s.t0, t1: s.t1 }));
      if (pr.length === 1) return [{ module: pr[0].module, t0: pr[0].t0, t1: pr[0].t0 + Math.PI * 2 }];
      const n = pr.length, coupes = pr.map((a, i) => {
        const c = pr[(i + 1) % n], debutC = c.t0 + (i === n - 1 ? Math.PI * 2 : 0), trou = debutC - a.t1;
        const ca = charge.get(a.module).get(layer), cc = charge.get(c.module).get(layer), sa = a.t1 - a.t0, sc = c.t1 - c.t0;
        return a.t1 + Math.min(trou, Math.max(0, (ca * (sa + sc + trou)) / (ca + cc) - sa));
      });
      return pr.map((s, i) => ({ module: s.module, t0: i ? coupes[i - 1] : coupes[n - 1] - Math.PI * 2, t1: coupes[i] }));
    };

    // Chaque anneau est rempli secteur par secteur, en rangées concentriques (rangement en étagères
    // dans le repère déroulé arc × rayon) ; sa profondeur est celle du secteur le plus chargé.
    const rings = []; const placed = []; const reel = new Map(); const taux = new Map(); let debords = 0;
    let Ra = R0 + ROAD;
    for (const layer of ordre) {
      reel.set(layer, Ra);
      let profondeur = 0; const creuse = []; const secteurs = preter(layer);
      for (const sec of secteurs) {
        const lot = lots.get(sec.module).get(layer);
        sec.rangees = [];
        let r = Ra, rangee = [], hauteurRangee = 0, u = 0;
        const largeur = (rr) => (sec.t1 - sec.t0) * rr - AVENUE;
        const poser = () => {
          sec.rangees.push(rangee);
          r += hauteurRangee + PAD; rangee = []; hauteurRangee = 0; u = 0;
        };
        for (const it of lot) {
          const w = it.s + PAD;
          if (u + w > largeur(r) && rangee.length) poser();
          if (w > largeur(r) + 1e-9) debords++;
          const p = { e: it.e, s: it.s };
          rangee.push(p); placed.push(p); u += w; hauteurRangee = Math.max(hauteurRangee, it.s);
        }
        if (rangee.length) poser();
        profondeur = Math.max(profondeur, r - Ra); creuse.push([sec.module, r - Ra]);
      }
      // Part de la profondeur de l'anneau qu'occupe chaque secteur : 1 pour celui qui l'impose.
      for (const [m, d] of creuse) taux.set(m, Math.max(taux.get(m) || 0, d / profondeur));
      rings.push({ layer, Ra, Rb: Ra + profondeur, secteurs });
      Ra += profondeur + ROAD;
    }
    return { R0, sectors, rings, placed, reel, taux, debords, debut, poids, pret };
  }

  // Cœur : parmi les rayons sans débord (au-dessus de la taille propre du cœur), celui qui donne le
  // plus petit disque. Un cœur trop petit raccourcit le tour et creuse les anneaux ; trop grand, il
  // laisse un disque vide au centre (django : 102 de rayon pour un disque de 210, avant le 17/12/2026).
  // Filet, et point de départ : la règle d'avant le 17/12/2026, où chaque secteur a l'angle de son plus gros bâtiment au
  // bord du premier anneau et où ces angles tiennent dans les trois quarts du cercle — aucun débord
  // possible (mesuré le 16/12/2026 : 80 modules de 6 éléments faisaient 463 paires de bâtiments
  // recouverts sans elle, zéro avec).
  const AJUSTEMENTS = 8, GRILLE = 12;
  const coeur = core ? 13 + core.complexity * 6 : 8;
  const sommeAngles = modules.reduce((a, m) => a + Math.max(0, ...[...lots.get(m).values()].map((lot) => lot[0].s)) + AVENUE + PAD, 0);
  const R0sur = Math.max(coeur, sommeAngles / (Math.PI * 2 * 0.75) - ROAD);
  const partout = (R) => new Map(ordre.map((l) => [l, R]));
  const bord = (essai) => (essai.rings.length ? essai.rings[essai.rings.length - 1].Rb : essai.R0);
  // Minorant du bord du disque pour un cœur R0 : chaque anneau contient au moins l'emprise de ses
  // bâtiments. Un rayon dont le minorant dépasse le meilleur disque trouvé n'est pas essayé.
  const aire = new Map(ordre.map((l) => [l, items.filter((it) => it.e.layer === l).reduce((a, it) => a + it.s * it.s, 0)]));
  const minorant = (R0) => { let Ra = R0 + ROAD, Rb = R0; for (const l of ordre) { Rb = Math.sqrt(Ra * Ra + aire.get(l) / Math.PI); Ra = Rb + ROAD; } return Rb; };
  let D = disposer(R0sur, partout(R0sur + ROAD), total, false);
  // Essais pour un cœur R0, avec chacune des deux répartitions. Les besoins d'angle se mesurent aux
  // bords d'anneaux estimés `debut`, ceux qu'a obtenus l'essai précédent (y compris au rayon
  // précédent, les rayons étant essayés dans l'ordre croissant). Un essai sans débord ajuste les
  // poids sur la disposition obtenue : un secteur qui n'occupe qu'une part de la profondeur de ses
  // anneaux cède de l'angle à ceux qui l'imposent (les bâtiments ne se coupent pas : une répartition
  // par surface laisse un secteur étroit empiler ses bâtiments sur une seule colonne).
  // Chaque répartition est essayée sans et avec prêt d'angle : la plus petite l'emporte.
  const variantes = [total, equilibre].flatMap((poids) => [false, true].map((pret) => ({ poids, pret })));
  const debut = new Map(variantes.map((v) => [v, partout(coeur + ROAD)]));
  const essayer = (R0) => {
    if (minorant(R0) >= bord(D)) return;
    for (const v of variantes) {
      let p = v.poids;
      for (let k = 0, essais = 0; k < AJUSTEMENTS && essais < AJUSTEMENTS + 4; essais++) {
        const essai = disposer(R0, new Map(ordre.map((l) => [l, Math.max(R0 + ROAD, debut.get(v).get(l))])), p, v.pret);
        debut.set(v, essai.reel);
        if (essai.debords) continue;
        if (bord(essai) < bord(D)) D = essai;
        p = new Map(modules.map((m) => [m, p.get(m) * Math.sqrt(essai.taux.get(m) || 1)]));
        k++;
      }
    }
  };
  // Grille de rayons entre la taille propre du cœur et le filet, puis affinage autour du meilleur.
  if (R0sur > coeur) {
    const pas = (R0sur / coeur) ** (1 / GRILLE), grille = Array.from({ length: GRILLE }, (_, i) => coeur * pas ** i);
    for (const R0 of grille) essayer(R0);
    for (let i = 1; i < 4; i++) { essayer(D.R0 * pas ** (i / 4)); essayer(D.R0 / pas ** (i / 4)); }
  }
  // À disque égal, la disposition sans prêt l'emportait et laissait des plaques noires nues dans les
  // anneaux où un module n'a rien (trois sur ce dépôt, 53 fichiers, le 23/12/2026) : les mêmes secteurs
  // sont rejoués avec prêt, et gardés si le disque ne grandit pas. Sans trou (la démo), rien n'est rejoué.
  const troue = D.rings.some((g) => g.secteurs.length < D.sectors.filter((s) => s.t1 > s.t0).length);
  if (!D.pret && troue) {
    const essai = disposer(D.R0, D.debut, D.poids, true);
    if (essai.debords <= D.debords && bord(essai) <= bord(D) + 1e-9) D = essai;
  }
  const { R0, sectors, rings, placed } = D;
  for (const g of rings) for (const sec of g.secteurs) {
    remplirQuartier(sec.rangees, g, sec, AVENUE, PAD);
    delete sec.rangees;
  }
  for (const p of placed) { p.x = p.r * Math.cos(p.theta); p.z = -p.r * Math.sin(p.theta); }
  const Rmax = rings.length ? rings[rings.length - 1].Rb : R0;
  // Filet : tout élément que la disposition n'a pas placé (ni en bâtiment, ni en cœur) est nommé,
  // pour que la visionneuse le dise au lieu de le perdre en silence.
  const poses = new Set(placed.map((p) => p.e)); if (core) poses.add(core);
  for (const e of elements) if (!poses.has(e)) ignores.push(e.name || e.id || e.kind || texte('unnamed element', 'élément sans nom'));
  return { R0, ROAD, AVENUE, rings, sectors, placed, ignores, Rmax, core };
}

// Cadrage de « vue=proche » : le quartier le plus bâti, vu depuis l'extérieur du wafer, le cœur en second
// plan. Jusqu'au 23/12/2026 la vue visait presque le centre : le cœur prenait plus de la moitié de l'écran.
// La cible est à mi-chemin entre le cœur et le bord, le recul suit la largeur de cette couronne bâtie,
// avec un plancher : sur un petit projet, un seul grand bâtiment remplirait l'écran.
const RECUL_MIN = 58;
export function cadrageProche(L) {
  const couronne = Math.max(8, L.Rmax - L.R0), r = L.R0 + couronne * 0.5, PAS = 48;
  const au = (rayon, t) => [rayon * Math.cos(t), -rayon * Math.sin(t)];
  let theta = 0, max = -1;
  for (let i = 0; i < PAS; i++) {
    const t = (i / PAS) * Math.PI * 2, [x, z] = au(r, t);
    // Emprise bâtie autour de la cible, qui s'éteint à une demi-couronne de distance.
    const bati = L.placed.reduce((a, p) => a + p.s * p.s * Math.max(0, 1 - Math.hypot(p.x - x, p.z - z) / (couronne * 0.5)), 0);
    if (bati > max) { max = bati; theta = t; }
  }
  // De biais (35°), pour que le cœur passe sur le côté et que les rues ne filent pas droit vers lui.
  const [cx, cz] = au(r, theta), [dx, dz] = au(1, theta + 0.61), recul = Math.max(RECUL_MIN, couronne * 1.15), plongee = 0.56;
  return {
    cible: [cx, 0, cz],
    position: [cx + dx * recul * Math.cos(plongee), recul * Math.sin(plongee), cz + dz * recul * Math.cos(plongee)],
  };
}

// Cadrage d'un groupe de points dans une zone libre de l'écran (hors fiche, légende, recherche), sans
// changer la direction de la vue. Tout se compte dans le repère de la caméra : `points` = [droite, haut,
// vers l'arrière] ; `zone` = { gauche, droite, bas, haut }, pentes des bords de la zone (abscisse / profondeur).
// Chaque bord donne une contrainte linéaire sur la caméra, d'où un recul exact, sans recherche pas à pas.
export function cadrageZone(points, zone) {
  const axe = (k, min, max) => {
    let a = -Infinity, b = Infinity;
    for (const p of points) { a = Math.max(a, p[k] + max * p[2]); b = Math.min(b, p[k] + min * p[2]); }
    // Recul le plus court qui fait tenir l'axe, puis position centrée entre les deux bords pour un recul donné.
    return { recul: (a - b) / (max - min), centre: (z) => (a - max * z + b - min * z) / 2 };
  };
  const x = axe(0, zone.gauche, zone.droite), y = axe(1, zone.bas, zone.haut);
  return { recul: Math.max(x.recul, y.recul), position: (z) => [x.centre(z), y.centre(z), z] };
}
// Vrai si tous les points tiennent déjà dans la zone, vus d'une caméra posée à l'origine du repère.
export const dansZone = (points, zone) => points.every(([x, y, z]) => z < 0
  && x >= zone.gauche * -z && x <= zone.droite * -z && y >= zone.bas * -z && y <= zone.haut * -z);

// Cadrage de la vue du départ : le wafer entier ET le sommet des bâtiments, sous la barre de recherche.
// Jusqu'au 23/12/2026 le recul ne suivait que le rayon : sur trois vrais projets sur trois, le haut du
// processeur central sortait de l'écran. La vue garde le recul et la cible d'origine quand tout y tient
// (la démo) ; sinon la cible monte tant que le bord avant du wafer reste visible, puis la caméra recule.
// `points` : coins hauts des bâtiments ; `haut` et `gauche` : parts de l'écran prises en tête et par la légende
// (0 à 1) ; `rempart` : rayon du mur, qui déborde du wafer.
// `decalage` rendu : part de la largeur dont l'image glisse à droite, pour centrer la ville à côté de la légende.
const VERS = [0.12, 0.45, 0.89], BAS_MAX = 0.93;
// Sur un écran vertical, la largeur impose le recul : sous la plongée d'origine (27°) la ville n'y était
// qu'une galette au milieu du vide. La caméra monte donc à mesure que l'écran se resserre, en continu,
// jusqu'à PLONGEE_MAX sur un téléphone ; au-delà les façades disparaissent. Dès LARGE, rien ne change.
const LARGE = 1.25, ETROIT = 0.5, PLONGEE_MAX = 48 * (Math.PI / 180);
export function directionDepart(aspect) {
  const plan = Math.hypot(VERS[0], VERS[2]), t = Math.min(1, Math.max(0, (LARGE - aspect) / (LARGE - ETROIT)));
  if (!t) return VERS;
  const origine = Math.atan2(VERS[1], plan), plongee = origine + (PLONGEE_MAX - origine) * t;
  return [(VERS[0] / plan) * Math.cos(plongee), Math.sin(plongee), (VERS[2] / plan) * Math.cos(plongee)];
}
// La ville reste grande : la caméra ne recule que de RECUL_LEGENDE au plus pour faire place à la légende, et l'image
// glisse sans que la ville passe à moins de MARGE du bord droit. Ce qui dépasse encore reste sous la légende.
const RECUL_LEGENDE = 1.08, MARGE = 0.015;
export function cadrageDepart({ points, rayon, aspect, fov, haut, gauche = 0, rempart = rayon }) {
  const base = rayon * Math.max(2.62, 4.25 / aspect), vue = cadrageEntier({ points, rayon, aspect, fov, haut, base });
  if (!gauche) return { ...vue, decalage: 0 };
  // Un coin de boîte hors du disque n'est pas un bâtiment : la boîte commune des annexes est un
  // carré autour de la ville.
  const contour = [...bordDe(rempart), ...points.filter(([x, , z]) => Math.hypot(x, z) <= rempart)];
  let v = vue, [g, d] = largeurVue(v, contour, aspect, fov);
  for (let k = 1.01; d - g > 1 - gauche - 2 * MARGE && k <= RECUL_LEGENDE + 1e-9; k += 0.01) {
    v = cadrageEntier({ points, rayon, aspect, fov, haut, base: vue.recul * k });
    [g, d] = largeurVue(v, contour, aspect, fov);
  }
  return { ...v, decalage: Math.max(0, Math.min((gauche + 1 - g - d) / 2, 1 - MARGE - d)) };
}
const bordDe = (rayon) => Array.from({ length: 48 }, (_, i) => [rayon * Math.cos((i / 48) * Math.PI * 2), 0, rayon * Math.sin((i / 48) * Math.PI * 2)]);
// Bords gauche et droit de la ville à l'écran, 0 à gauche et 1 à droite.
function largeurVue({ position, cible }, contour, aspect, fov) {
  const f = cible.map((c, k) => c - position[k]), n = Math.hypot(...f), [fx, fy, fz] = f.map((v) => v / n), plan = Math.hypot(fx, fz);
  const large = 2 * aspect * Math.tan((fov * Math.PI) / 360);
  let g = Infinity, d = -Infinity;
  for (const p of contour) {
    const x = p[0] - position[0], h = p[1] - position[1], z = p[2] - position[2];
    const e = 0.5 + (z * fx - x * fz) / plan / ((x * fx + h * fy + z * fz) * large);
    g = Math.min(g, e); d = Math.max(d, e);
  }
  return [g, d];
}
function cadrageEntier({ points, rayon, aspect, fov, haut, base }) {
  const vers = directionDepart(aspect), norme = Math.hypot(...vers), tan = Math.tan((fov * Math.PI) / 360);
  const bord = bordDe(rayon);
  let vue;
  for (let recul = base, i = 0; i < 80; i++, recul *= 1.03) {
    const position = vers.map((v) => (v / norme) * recul);
    for (let y = -0.15; y <= 0.4; y += 0.025) {
      vue = { position, cible: [0, y * rayon, 0], recul };
      // Hauteur à l'écran d'un point, 0 en haut et 1 en bas ; un point derrière la caméra ne tient pas.
      const f = vue.cible.map((c, k) => c - position[k]), n = Math.hypot(...f), [fx, fy, fz] = f.map((v) => v / n), plan = Math.hypot(fx, fz);
      const ecran = (p) => {
        const x = p[0] - position[0], h = p[1] - position[1], z = p[2] - position[2], loin = x * fx + h * fy + z * fz;
        return loin > 0 ? 0.5 - (h * plan - ((x * fx + z * fz) * fy) / plan) / (loin * tan * 2) : NaN;
      };
      if (!bord.every((p) => ecran(p) <= BAS_MAX)) break;
      if (points.every((p) => ecran(p) >= haut)) return vue;
    }
  }
  return vue;
}
