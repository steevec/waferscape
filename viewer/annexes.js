// Annexes d'un bâtiment : les petits équipements posés dans sa cour ou sur son toit. Ils disent ce
// que fait le code, que le bâtiment soit une pièce 3D (viewer/models) ou un bâtiment procédural :
//   - requêtes SQL -> cuves et conduits ; tables citées par un modèle -> silos ; volume d'une table -> cuves ;
//   - appels réseau ou externes -> parabole et pylône ; opérations DOM, événements -> capteurs ;
//   - routes et clés étrangères -> bornes ; tests -> balises ; feuilles de style -> panneaux lumineux ;
//   - fonctions -> cheminées ; complexité, nombre de méthodes -> climatiseuses.
// Le nombre suit la mesure (annexesDe). Les voyants prennent la couleur du lien qui correspond
// (materials.js, LINK_COLOR) ou celle du genre.
// Toutes les annexes de même sorte et de même couleur se dessinent en un seul appel (InstancedMesh) :
// un bâtiment laisse les siennes « en attente » (groupe.userData.annexes, kit.js), la ville les pose
// ensuite (creerPoseur, city.js). Survol et sélection les visent comme le bâtiment lui-même.
import * as THREE from 'three';
import { Builder, Pose, mergeGeometries, profilGeo } from './primitives.js';
import { ACCENT, LINK_COLOR } from './materials.js';

const BLANC = '#e6f2ff';
const entre = (v, a, b) => Math.min(b, Math.max(a, v));

// Chaque sorte : emprise à l'échelle 1 (w le long, p en travers), hauteur, construction à l'origine
// (base sur y = 0, voyants tournés vers +x), par matière. `coul` : couleur de ses voyants.
// N'utiliser que les matières de materials.js (ce sont aussi celles des tests, scripts/robustesse.test.js).
export const TYPES = {
  // Cuve de stockage : réservoir blanc cerclé de métal, voyant vertical et collier lumineux au dôme.
  cuve: { w: 0.9, p: 0.9, h: 1.15, faire(p, M, coul) {
    p.cyl(M.gunmetal(), 0.43, 0.45, 0.08, 0, 0, 0, 20);
    p.cyl(M.ceramic(), 0.37, 0.39, 0.72, 0, 0.08, 0, 20);
    p.ring(M.metal(), 0.385, 0.022, 0, 0.3, 0, 20); p.ring(M.metal(), 0.385, 0.022, 0, 0.58, 0, 20);
    p.slab(M.light(coul), 0.05, 0.44, 0.06, 0.385, 0.2, 0);
    p.cyl(M.metal(), 0.36, 0.38, 0.05, 0, 0.8, 0, 20);
    p.sphere(M.smooth(), 0.3, 0, 0.85, 0, true);
    p.ring(M.light(coul), 0.3, 0.015, 0, 0.86, 0, 24);
  } },
  // Silos : trois cellules blanches à voyant, côte à côte sur un socle sombre.
  silo: { w: 0.9, p: 0.5, h: 0.78, faire(p, M, coul) {
    p.box(M.gunmetal(), 0.86, 0.08, 0.46, 0, 0, 0, 0, 0.02);
    for (const u of [-0.28, 0, 0.28]) {
      p.cyl(M.ceramic(), 0.13, 0.14, 0.58, u, 0.08, 0, 14);
      p.cyl(M.metal(), 0.14, 0.13, 0.06, u, 0.66, 0, 14);
      p.cyl(M.light(coul), 0.08, 0.08, 0.05, u, 0.72, 0, 10);
    }
  } },
  // Pylône : mât sur traverses, feux au sommet et en bout de traverse.
  pylone: { w: 0.5, p: 0.5, h: 1.98, faire(p, M, coul) {
    p.cyl(M.gunmetal(), 0.2, 0.23, 0.08, 0, 0, 0, 16);
    p.cyl(M.metal(), 0.03, 0.07, 1.75, 0, 0.08, 0, 10);
    p.slab(M.metal(), 0.46, 0.035, 0.05, 0, 1.3, 0); p.slab(M.metal(), 0.05, 0.035, 0.34, 0, 1.5, 0);
    for (const u of [-0.21, 0.21]) p.cyl(M.light(coul), 0.03, 0.03, 0.08, u, 1.3, 0, 8);
    p.sphere(M.light(coul), 0.08, 0, 1.9, 0);
  } },
  // Parabole : coupelle inclinée sur son pied, excitateur lumineux au foyer.
  parabole: { w: 0.85, p: 0.63, h: 1.15, faire(p, M, coul) {
    p.cyl(M.gunmetal(), 0.15, 0.18, 0.32, 0, 0, 0, 14);
    p.cyl(M.metal(), 0.05, 0.06, 0.4, 0, 0.32, 0, 8);
    p.add(M.metal(), new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8), 0.07, 0.76, 0, 0, 0, -1.05);
    p.add(M.smooth(), coupelle().clone(), 0.14, 0.8, 0, 0, 0, -1.05);
    p.add(M.metal(), new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), 0.235, 0.855, 0, 0, 0, -1.05);
    p.sphere(M.light(coul), 0.045, 0.313, 0.9, 0);
  } },
  // Borne : piquet bas à anneau lumineux.
  borne: { w: 0.26, p: 0.26, h: 0.46, faire(p, M, coul) {
    p.cyl(M.gunmetal(), 0.11, 0.13, 0.08, 0, 0, 0, 12);
    p.cyl(M.gunmetal(), 0.075, 0.1, 0.32, 0, 0.08, 0, 12);
    p.ring(M.light(coul), 0.085, 0.018, 0, 0.33, 0, 16);
    p.cyl(M.light(coul), 0.06, 0.075, 0.06, 0, 0.4, 0, 12);
  } },
  // Balise : poteau fin surmonté d'un barreau lumineux des deux côtés.
  balise: { w: 0.32, p: 0.24, h: 0.94, faire(p, M, coul) {
    p.cyl(M.gunmetal(), 0.1, 0.12, 0.06, 0, 0, 0, 12);
    p.cyl(M.metal(), 0.025, 0.035, 0.8, 0, 0.06, 0, 8);
    p.box(M.gunmetal(), 0.32, 0.08, 0.08, 0, 0.86, 0, 0, 0.015);
    for (const cote of [1, -1]) p.slab(M.light(coul), 0.26, 0.05, 0.02, 0, 0.875, cote * 0.045);
  } },
  // Capteur : poteau à tête, œil lumineux tourné vers +x.
  capteur: { w: 0.32, p: 0.3, h: 0.72, faire(p, M, coul) {
    p.cyl(M.gunmetal(), 0.12, 0.14, 0.07, 0, 0, 0, 12);
    p.cyl(M.metal(), 0.03, 0.04, 0.5, 0, 0.07, 0, 8);
    p.box(M.ceramic(), 0.2, 0.16, 0.26, 0, 0.56, 0, 0, 0.03);
    p.tube(M.light(coul), 0.05, 0.03, 0.105, 0.64, 0, 'x', 10);
  } },
  // Climatiseuse : caisson blanc à grille, voyant.
  clim: { w: 0.8, p: 0.5, h: 0.42, faire(p, M, coul) {
    p.box(M.gunmetal(), 0.8, 0.06, 0.5, 0, 0, 0, 0, 0.015);
    p.box(M.ceramic(), 0.76, 0.32, 0.46, 0, 0.06, 0, 0, 0.04);
    p.slab(M.dark(), 0.56, 0.03, 0.3, 0, 0.37, 0);
    for (let i = 0; i < 4; i++) p.slab(M.deep(), 0.5, 0.015, 0.025, 0, 0.395, -0.09 + i * 0.06);
    p.slab(M.light(coul), 0.16, 0.03, 0.03, 0.22, 0.3, 0.235);
  } },
  // Cheminée : conduite verticale à deux colliers et bande lumineuse.
  cheminee: { w: 0.42, p: 0.42, h: 1.23, faire(p, M, coul) {
    p.cyl(M.gunmetal(), 0.19, 0.21, 0.09, 0, 0, 0, 14);
    p.cyl(M.metal(), 0.09, 0.14, 1.08, 0, 0.09, 0, 14);
    p.ring(M.gunmetal(), 0.145, 0.02, 0, 0.5, 0, 16); p.ring(M.gunmetal(), 0.125, 0.02, 0, 0.95, 0, 16);
    p.cyl(M.light(coul), 0.112, 0.115, 0.08, 0, 0.82, 0, 14);
    p.cyl(M.deep(), 0.11, 0.1, 0.06, 0, 1.17, 0, 14);
  } },
  // Conduit : tube couché sur deux supports, bague lumineuse au milieu.
  conduit: { w: 1.0, p: 0.26, h: 0.29, faire(p, M, coul) {
    for (const u of [-0.32, 0.32]) p.box(M.gunmetal(), 0.12, 0.2, 0.2, u, 0, 0, 0, 0.02);
    p.tube(M.metal(), 0.07, 0.96, 0, 0.2, 0, 'x', 12);
    p.tube(M.light(coul), 0.075, 0.12, 0, 0.2, 0, 'x', 12);
    for (const u of [-0.42, 0.42]) p.add(M.chrome(), new THREE.TorusGeometry(0.075, 0.015, 6, 14), u, 0.2, 0, 0, Math.PI / 2, 0);
  } },
  // Panneau : enseigne lumineuse des deux côtés, sur deux poteaux.
  panneau: { w: 1.0, p: 0.16, h: 0.92, faire(p, M, coul) {
    for (const u of [-0.38, 0.38]) { p.cyl(M.gunmetal(), 0.05, 0.06, 0.06, u, 0, 0, 10); p.cyl(M.metal(), 0.028, 0.034, 0.84, u, 0.06, 0, 8); }
    p.box(M.gunmetal(), 0.94, 0.5, 0.08, 0, 0.42, 0, 0, 0.02);
    for (const cote of [1, -1]) p.slab(M.light(coul), 0.84, 0.4, 0.03, 0, 0.47, cote * 0.05);
  } },
};

// Coupelle de la parabole : bol fermé à paroi mince (profil extérieur, bord, profil intérieur), ouvert vers +y.
let coupelleModele = null;
function coupelle() {
  if (!coupelleModele) coupelleModele = profilGeo([[0, 0], [0.2, 0.06], [0.3, 0.13], [0.31, 0.15], [0.29, 0.155], [0.18, 0.095], [0, 0.03]], 24);
  return coupelleModele;
}

// Nombre d'annexes que vaut une mesure : 0 sous le seuil, puis 1, et un de plus à chaque palier de ×4 (4 au plus).
export function paliers(v, seuil) { return !(v >= seuil) ? 0 : Math.min(4, 1 + Math.floor(Math.log(v / seuil) / Math.log(4))); }
const unOuDeux = (v, seuil) => (v < 1 ? 0 : v >= seuil ? 2 : 1);

// Ce que le code d'un élément réclame comme annexes, par ordre de priorité de pose :
// [{ type, lieu: 'cour' | 'toit', n, coul, avant }] — `avant` : se pose de préférence devant, côté rue.
// Les règles s'ajoutent les unes aux autres. Sans mesure (features absentes) : rien, ou presque.
export function annexesDe(e) {
  const f = e.features && typeof e.features === 'object' ? e.features : {};
  const n = (c) => { const v = f[c]; return Number.isFinite(v) && v > 0 ? v : 0; };
  const lignes = Number.isFinite(e.lines) && e.lines > 0 ? e.lines : 0;
  const c = entre(Number.isFinite(e.complexity) ? e.complexity : 0, 0, 1);
  const sql = n('sql'), dom = n('dom'), methods = n('methods');
  const liste = [];
  const ajoute = (ok, nombre, type, lieu, coul, avant = false) => { if (ok && nombre > 0) liste.push({ type, lieu, n: nombre, coul, avant }); };
  // Stockage : une classe ou un modèle qui parle SQL a des cuves (et un conduit dès quatre requêtes) ;
  // un modèle cite des tables : un silo chacune, trois au plus ; une table à gros volume a des cuves.
  ajoute(e.kind === 'class' || e.kind === 'model', paliers(sql, 1), 'cuve', 'cour', LINK_COLOR.sql);
  ajoute(e.kind === 'class', sql >= 4 ? Math.min(3, paliers(sql, 1) - 1) : 0, 'conduit', 'cour', LINK_COLOR.sql);
  ajoute(e.kind === 'model', Math.min(3, n('tables')), 'silo', 'cour', ACCENT.model);
  ajoute(e.kind === 'table', n('rows') >= 10000 ? Math.min(3, 1 + Math.floor(Math.log10(n('rows') / 10000))) : 0, 'cuve', 'cour', ACCENT.table);
  // Réseau : une classe qui appelle dehors a un pylône ; une page ou un composant qui fait des requêtes a une parabole.
  ajoute(e.kind === 'class', unOuDeux(n('externalCalls'), 4), 'pylone', 'toit', LINK_COLOR.http);
  ajoute(e.kind === 'page' || e.kind === 'component', unOuDeux(n('fetch'), 4), 'parabole', 'toit', LINK_COLOR.http);
  // Interface : les opérations DOM et les événements ont des capteurs devant le bâtiment.
  ajoute(e.kind === 'page' || e.kind === 'component', dom >= 5 ? Math.min(3, 1 + Math.floor(dom / 10)) : 0, 'capteur', 'cour', ACCENT[e.kind] || BLANC, true);
  ajoute(e.kind === 'component', n('events') >= 5 ? 1 : 0, 'capteur', 'cour', ACCENT.component, true);
  // Circulation : les routes et les clés étrangères ont des bornes.
  ajoute(e.kind === 'routes', paliers(n('routes'), 1), 'borne', 'cour', ACCENT.routes, true);
  ajoute(e.kind === 'table', Math.min(4, n('foreignKeys')), 'borne', 'cour', LINK_COLOR.fk, true);
  // Métier : les fonctions ont des cheminées, les tests des balises, les styles des panneaux.
  ajoute(e.kind === 'functions', unOuDeux(n('functions'), 10), 'cheminee', 'toit', ACCENT.functions);
  ajoute(e.kind === 'test', unOuDeux(n('tests'), 20), 'balise', 'cour', ACCENT.test, true);
  ajoute(e.kind === 'style', unOuDeux(lignes, 350), 'panneau', 'cour', ACCENT.style, true);
  // Refroidissement : un code complexe, une classe à beaucoup de méthodes (on retient la pire des deux).
  ajoute(true, Math.max(c >= 0.5 ? Math.min(3, 1 + Math.floor((c - 0.5) * 4)) : 0, methods >= 8 ? Math.min(3, 1 + Math.floor((methods - 8) / 12)) : 0), 'clim', 'toit', BLANC);
  return liste;
}

// Demande développée : une entrée par annexe à poser.
export const developper = (demande) => demande.flatMap((a) => Array.from({ length: a.n }, () => a));

// Place une annexe dans la cour : les bandes entre le carré de la pièce (côté P, centre cx) et le bord du
// socle (côté s), dans le repère du bâtiment (+x = face visible, cote = ±1 selon la rangée).
// `prises` : ce qui occupe déjà le sol ({ x, z, hx, hz }, demi-étendues). Rend null si rien ne convient :
// l'annexe est alors absente.
export function placeCour({ s, cx, P, H = 0, cote = 1 }, a, r, prises = []) {
  const t = TYPES[a.type], demi = s / 2;
  // Échelle : elle suit la pièce, mais l'annexe tient toujours dans la bande de devant, la seule qui existe
  // quand le bâtiment est collé à l'arrière de la parcelle (elle fait alors le double).
  const bande = demi - P / 2 - Math.min(0, cote * cx);
  const k = Math.min(entre(P / 5, 0.4, 1.1) * (0.85 + 0.3 * r()), (bande - 0.16) / Math.min(t.w, t.p));
  if (k < 0.3) return null;
  for (let essai = 0; essai < 24; essai++) {
    // Bande tirée : devant (côté visible), derrière, ou d'un côté. Les annexes « avant » (bornes, balises,
    // panneaux, capteurs) y vont presque toujours : on les voit depuis la rue. Les autres aussi le plus
    // souvent, la vue d'ensemble ne voyant pas l'arrière des bâtiments. Les objets ronds tournent au
    // hasard (dans la limite de la bande, serrer), les autres suivent la bande.
    const u = r(), rond = Math.abs(t.w - t.p) < 1e-3;
    const d = r() - 0.5, devant = r() < (a.avant ? 0.85 : 0.7), leCote = r() < 0.5 ? 1 : -1;
    let x, z, ry, hx, hz;
    if (u < 0.65) { // devant ou derrière : bande le long de z
      const b0 = devant ? cx + cote * P / 2 : cx - cote * P / 2, b1 = devant ? cote * demi : -cote * demi;
      const lo = Math.min(b0, b1), largeur = Math.abs(b1 - b0);
      ry = rond ? serrer(t, k, (devant === (cote > 0) ? 0 : Math.PI) + d * 1.2, largeur) : (r() < 0.5 ? 1 : -1) * Math.PI / 2 + d * 0.12;
      [hx, hz] = etendues(t, k, ry);
      if (largeur < 2 * hx + 0.08 || demi - hz < 0.02) continue;
      x = lo + hx + 0.04 + r() * (largeur - 2 * hx - 0.08);
      z = (r() - 0.5) * 2 * (demi - hz - 0.02);
    } else { // côté : bande le long de x, à z = ± (P/2 .. demi)
      const largeur = demi - P / 2;
      ry = rond ? serrer(t, k, (cote > 0 ? 0 : Math.PI) + d * 1.2, largeur) : (cote > 0 ? 0 : Math.PI) + d * 0.12;
      [hx, hz] = etendues(t, k, ry);
      const libre = Math.min(P / 2, demi - hx - 0.02 - Math.abs(cx));
      if (largeur < 2 * hz + 0.08 || libre < 0) continue;
      x = cx + (r() - 0.5) * 2 * libre;
      z = leCote * (P / 2 + hz + 0.04 + r() * (largeur - 2 * hz - 0.08));
    }
    if (Math.abs(x) + hx > demi || Math.abs(z) + hz > demi) continue; // dans le socle
    if (Math.abs(x - cx) - hx < P / 2 + 0.02 && Math.abs(z) - hz < P / 2 + 0.02) continue; // hors de la pièce
    if (prises.some((q) => Math.abs(x - q.x) < hx + q.hx + 0.04 && Math.abs(z - q.z) < hz + q.hz + 0.04)) continue;
    return { x, y: H, z, ry, k, hx, hz };
  }
  return null;
}
// Un objet rond voit son emprise grandir d'un tiers quand il tourne (sa diagonale). Si la bande est plus
// étroite que cette diagonale, on resserre son angle sur l'axe de la bande au lieu de le rejeter. Sans cela,
// 852 tirages sur 20 000 d'une cuve seule sur une parcelle de côté 9 revenaient sans pose (17/12/2026).
function serrer(t, k, ry, largeur) {
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), butee = (largeur - 0.08) / 2 - 1e-6;
  if ((c * t.w + s * t.p) * k / 2 + 0.01 <= butee) return ry;
  // cos θ + sin θ = L donne le plus grand écart à l'axe qui tienne dans la bande.
  const L = Math.min(Math.SQRT2, Math.max(1, ((butee - 0.01) * 2) / (t.w * k))), theta = Math.PI / 4 - Math.acos(L / Math.SQRT2);
  const axe = Math.round(ry / (Math.PI / 2)) * (Math.PI / 2);
  return axe + Math.sign(ry - axe || 1) * theta;
}
// Demi-étendues, dans le repère du bâtiment, du rectangle de l'annexe tournée de ry autour de la verticale.
function etendues(t, k, ry) {
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  return [(c * t.w + s * t.p) * k / 2 + 0.01, (s * t.w + c * t.p) * k / 2 + 0.01];
}

// Géométries des annexes, construites une fois par sorte et couleur : un maillage par matière.
export function construireKit(M) {
  const modeles = new Map();
  return (type, coul) => {
    const cle = type + '|' + coul;
    if (!modeles.has(cle)) {
      const b = new Builder();
      TYPES[type].faire(new Pose(b), M, coul);
      modeles.set(cle, [...b.parts].map(([material, geos]) => ({ geometry: mergeGeometries(geos, false), material })).filter((p) => p.geometry));
    }
    return modeles.get(cle);
  };
}

const AXE_Y = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _k = new THREE.Vector3();

// Reçoit les annexes en attente des bâtiments, puis les pose en instances (finir, une seule fois).
const REDUITE = new THREE.Matrix4().makeScale(0, 0, 0).elements;
export function creerPoseur(M) {
  const lots = new Map();
  return {
    // Annexe d'un bâtiment déjà placé (position, rotation, échelle : appeler updateMatrix avant).
    // Un bâtiment regroupé est étiré en hauteur (city.js, scale.y) : l'annexe suit le sommet de son
    // socle mais garde ses proportions.
    ajouter(groupe, proprietaire) {
      for (const a of groupe.userData.annexes || []) {
        const cle = a.type + '|' + a.coul;
        if (!lots.has(cle)) lots.set(cle, { type: a.type, coul: a.coul, poses: [] });
        _p.set(a.x, a.y * groupe.scale.y, a.z).applyMatrix4(groupe.matrix);
        lots.get(cle).poses.push({ matrice: new THREE.Matrix4().compose(_p, _q.setFromAxisAngle(AXE_Y, groupe.rotation.y + a.ry), _k.setScalar(a.k)), proprietaire });
      }
    },
    finir() {
      const groupe = new THREE.Group(), maillages = [], parProprietaire = new Map();
      if (lots.size) {
        const kit = construireKit(M);
        for (const { type, coul, poses } of lots.values()) {
          for (const { geometry, material } of kit(type, coul)) {
            const mesh = new THREE.InstancedMesh(geometry, material, poses.length);
            poses.forEach(({ matrice }, n) => mesh.setMatrixAt(n, matrice));
            mesh.instanceMatrix.needsUpdate = true;
            // Embrasement par instance : surbrillance du bâtiment (main.js) sans changer de matière, donc
            // sans changer le nombre d'appels de dessin.
            geometry.setAttribute('embrasement', new THREE.InstancedBufferAttribute(new Float32Array(poses.length), 1));
            const emissive = !material.emissiveMap && material.emissiveIntensity > 0 && material.emissive && material.emissive.getHex() !== 0;
            mesh.castShadow = !emissive && !material.transmission && !material.transparent; mesh.receiveShadow = !emissive;
            mesh.computeBoundingSphere();
            // Visée (main.js) : l'impact d'un rayon porte le numéro de l'instance.
            mesh.userData.annexes = { type, proprietaires: poses.map((pose) => pose.proprietaire) };
            poses.forEach(({ proprietaire }, n) => {
              if (!parProprietaire.has(proprietaire.id)) parProprietaire.set(proprietaire.id, []);
              parProprietaire.get(proprietaire.id).push([mesh, n]);
            });
            groupe.add(mesh); maillages.push(mesh);
          }
        }
      }
      return {
        groupe, maillages, nombre: [...lots.values()].reduce((somme, lot) => somme + lot.poses.length, 0),
        surligner(id, oui) {
          for (const [mesh, n] of parProprietaire.get(id) || []) { const a = mesh.geometry.attributes.embrasement; a.setX(n, oui ? 1 : 0); a.needsUpdate = true; }
        },
        // Retire les annexes des bâtiments pour lesquels cache(element) est vrai, et rend les autres à leur place :
        // réduite à un point, une instance ne se dessine plus et ne se vise plus.
        masquer(cache) {
          for (const mesh of maillages) {
            const matrices = mesh.instanceMatrix, poses = (mesh.userData.poses ??= matrices.array.slice());
            mesh.userData.annexes.proprietaires.forEach((e, n) => matrices.array.set(cache(e) ? REDUITE : poses.subarray(n * 16, n * 16 + 16), n * 16));
            matrices.needsUpdate = true;
          }
        },
      };
    },
  };
}
