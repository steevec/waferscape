// Silhouettes procédurales : plusieurs architectures par genre, pour que deux fichiers de même rôle ne
// donnent pas deux fois le même bâtiment. Celle d'origine de chaque genre reste dans kit.js ; le choix
// (choisirSilhouette) est tiré de l'identifiant : un même code redonne toujours la même ville.
//
// Règles communes :
//   - le bâtiment tient dans le carré de côté s × 1,12 (plus 0,1 de contacts) et repose sur y = 0 ;
//   - la hauteur suit la taille du fichier, le nombre de pièces répétées suit une mesure du code
//     (méthodes, fonctions, routes, tests, colonnes…), jamais le seul hasard ;
//   - la lumière porte la couleur du genre : c'est elle qui se lit de loin.
//
// Signature : (b, M, e, s, r, o) avec o = { toit(n, w, d, pose), contacts(y) }. `toit` pose les
// équipements réclamés par le code (annexes) puis n modules ; `contacts` les clés étrangères d'une table.
import * as THREE from 'three';
import { ACCENT } from './materials.js';
import { seeded } from './primitives.js';
import { texte } from './langue.js';

export const entre = (v, a, b) => Math.min(b, Math.max(a, v));
export const TAU = Math.PI * 2;
// Hauteur selon les lignes : même courbe que les bâtiments d'origine.
const haut = (e, bas, max, pas = 0.11) => Math.min(max, bas + Math.sqrt(e.lines) * pas);
// Nombre de pièces répétées : une par paquet de `par` occurrences de la mesure.
export const nombre = (v, defaut, par, min, max) => entre(Math.round((v || defaut) / par), min, max);
export const couleur = (e) => ACCENT[e.kind] || '#ffffff';

// Prisme à pans coupés (hexagone, octogone), arêtes chanfreinées en haut.
export function prisme(b, mat, R, h, x, y, z, pans = 6) {
  const c = Math.min(0.1, R * 0.12, h * 0.3);
  return b.lathe(mat, [[0, 0], [R, 0], [R, h - c], [R - c, h], [0, h]], x, y, z, pans);
}
// Cylindre couché, (x, y, z) = centre.
export function couche(b, mat, R, L, x, y, z, axe = 'x', seg = 20) {
  return b.add(mat, new THREE.CylinderGeometry(R, R, L, seg), x, y, z, axe === 'z' ? Math.PI / 2 : 0, 0, axe === 'x' ? Math.PI / 2 : 0);
}
const socleBlanc = (b, M, a, s, h = 0.24) => {
  b.box(M.ceramic(a), s * 1.1, h, s * 1.1, 0, 0, 0, 0, 0.07);
  b.box(M.gunmetal(), s, 0.06, s, 0, h, 0, 0, 0.02);
  return h + 0.06;
};

// Toit étroit et long (dans le sens z) : les équipements s'alignent en x, on le sert donc par quatre travées.
function toitLong(o, n, w, d, x, y, s) {
  for (let i = 0; i < 4; i++) o.toit(i < n ? 1 : 0, w, d / 4, { x, y, z: d * ((i + 0.5) / 4 - 0.5), k: entre(s * 0.13, 0.4, 1.1) });
}

// ---- Classes --------------------------------------------------------------------------------------

// Tour à gradins : un étage par paquet de méthodes, une gorge lumineuse entre deux étages.
function gradins(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.methods, 8, 5, 3, 6), H = haut(e, 1.8, 5, 0.13), h = H / n;
  let y = socleBlanc(b, M, a, s), w = s * 0.94;
  for (let i = 0; i < n; i++) {
    b.box(M.ceramic(a), w, h * 0.8, w, 0, y, 0, 0, 0.08);
    for (const sg of [1, -1]) {
      b.slab(M.deep(), 0.05, h * 0.42, w * 0.7, sg * w / 2, y + h * 0.18, 0);
      b.slab(M.deep(), w * 0.7, h * 0.42, 0.05, 0, y + h * 0.18, sg * w / 2);
      for (let q = -2; q <= 2; q++) b.slab(M.metal(), 0.07, h * 0.46, 0.05, sg * w / 2, y + h * 0.16, q * w * 0.15);
    }
    b.slab(M.light(a, 0.8), w * 0.88, h * 0.1, w * 0.88, 0, y + h * 0.8, 0);
    y += h * 0.9;
    if (i < n - 1) w *= 0.84;
  }
  b.box(M.gunmetal(), w * 0.9, 0.12, w * 0.9, 0, y, 0, 0, 0.03);
  o.toit(1, w * 0.86, w * 0.86, { y: y + 0.12 });
}

// Tours jumelles reliées par des passerelles : une passerelle par paquet de méthodes.
function jumelles(b, M, e, s, r, o) {
  const a = couleur(e), H = haut(e, 2, 5, 0.13), n = nombre(e.features.methods, 8, 7, 1, 4), w = s * 0.34;
  const y = socleBlanc(b, M, a, s), basse = 0.72 + r() * 0.14, sens = r() < 0.5 ? 1 : -1;
  for (const sg of [1, -1]) {
    const h = sg === sens ? H : H * basse, z = sg * s * 0.3;
    b.box(M.gunmetal(), s * 0.86, h * 0.94, w * 0.8, 0, y, z, 0, 0.04);
    for (const x of [1, -1]) b.box(M.ceramic(a), s * 0.26, h, w, x * s * 0.31, y, z, 0, 0.07);
    const etages = Math.max(4, Math.round(h * 3));
    for (let i = 0; i < etages; i++) b.slab(M.metal(), s * 0.34, 0.05, w * 0.88, 0, y + (h * 0.92 * (i + 0.5)) / etages, z);
    b.slab(M.light(a, 0.9), 0.07, h * 0.86, w * 0.9, s * 0.16, y, z);
    b.slab(M.light(a, 0.9), 0.07, h * 0.86, w * 0.9, -s * 0.16, y, z);
    if (sg === sens) o.toit(0, s * 0.84, w * 0.85, { y: y + h, z });
    else b.box(M.deep(), s * 0.5, 0.1, w * 0.6, 0, y + h * 0.94, z, 0, 0.03);
  }
  for (let i = 0; i < n; i++) {
    const yp = y + H * basse * (0.24 + (0.62 * (i + 0.5)) / n);
    b.box(M.ceramic(a), s * 0.24, 0.24, s * 0.3, 0, yp, 0, 0, 0.05);
    b.slab(M.light(a, 0.7), s * 0.26, 0.05, s * 0.28, 0, yp + 0.09, 0);
  }
}

// Orgues : faisceau de prismes hexagonaux, un par paquet de méthodes, le plus haut au centre.
function orgues(b, M, e, s, r, o) {
  const a = couleur(e), H = haut(e, 1.8, 4.8, 0.13), n = nombre(e.features.methods, 8, 3, 3, 6), R = s * 0.185;
  prisme(b, M.gunmetal(), s * 0.55, 0.26, 0, 0, 0, 6);
  const tuyau = (x, z, h) => {
    prisme(b, M.ceramic(a), R * 0.95, h, x, 0.26, z);
    b.lathe(M.light(a, 0.8), [[R * 0.6, 0], [R * 0.99, 0], [R * 0.99, 0.09], [R * 0.6, 0.09]], x, 0.26 + h * 0.72, z, 6);
    prisme(b, M.deep(), R * 0.66, 0.05, x, 0.26 + h, z);
  };
  for (let i = 0; i < n; i++) { const t = (i / 6) * TAU + Math.PI / 6; tuyau(Math.cos(t) * s * 0.33, Math.sin(t) * s * 0.33, H * (0.42 + r() * 0.38)); }
  tuyau(0, 0, H);
  o.toit(0, R * 1.3, R * 1.3, { y: 0.31 + H });
}

// ---- Fichiers de fonctions ------------------------------------------------------------------------

// Atelier à toits en dents de scie : un pan vitré lumineux par paquet de fonctions.
function atelier(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.functions, 8, 4, 2, 7), h = haut(e, 0.7, 2.2, 0.07), y = socleBlanc(b, M, a, s);
  const corps = s * 0.66, x0 = -s * 0.16, p = (s * 0.98) / n, m = Math.min(0.7, p * 0.6);
  b.box(M.ceramic(a), corps, h, s * 0.98, x0, y, 0, 0, 0.06);
  for (let i = 0; i < n; i++) {
    const z = -s * 0.49 + p * (i + 0.5);
    // Section triangulaire : verrière d'aplomb, pan de métal incliné.
    const forme = new THREE.Shape([new THREE.Vector2(-p / 2, 0), new THREE.Vector2(p / 2, 0), new THREE.Vector2(-p / 2, m)]);
    const g = new THREE.ExtrudeGeometry(forme, { depth: corps * 0.96, bevelEnabled: false });
    b.add(M.metal(), g, x0 + corps * 0.48, y + h, z, 0, -Math.PI / 2, 0);
    b.slab(M.light(a, 0.75), corps * 0.86, m * 0.6, 0.05, x0, y + h + m * 0.14, z - p / 2);
    b.slab(M.deep(), 0.05, h * 0.55, p * 0.55, x0 + corps / 2 + 0.01, y + h * 0.12, z);
    b.slab(M.light(a, 0.6), 0.06, 0.06, p * 0.55, x0 + corps / 2 + 0.02, y + h * 0.74, z);
  }
  b.box(M.ceramic(a), s * 0.28, h * 0.62, s * 0.92, s * 0.34, y, 0, 0, 0.06);
  toitLong(o, Math.round(e.complexity * 3), s * 0.26, s * 0.88, s * 0.34, y + h * 0.62, s);
}

// Chaîne de traitement : cuves couchées sur berceaux, une par paquet de fonctions, reliées en tête.
function cuverie(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.functions, 8, 5, 2, 6), y = socleBlanc(b, M, a, s), p = (s * 0.96) / n;
  const R = Math.min(p * 0.42, 0.95), L = s * 0.62, yc = y + 0.16 + R, x = -s * 0.14;
  for (let i = 0; i < n; i++) {
    const z = -s * 0.48 + p * (i + 0.5);
    couche(b, M.ceramic(a), R, L, x, yc, z, 'x', 28);
    for (const u of [-0.5, 0.5]) couche(b, M.metal(), R * 0.86, 0.14, x + u * (L + 0.1), yc, z, 'x', 28);
    for (const u of [-0.3, 0, 0.3]) couche(b, M.gunmetal(), R * 1.04, 0.09, x + u * L, yc, z, 'x', 28);
    couche(b, M.light(a, 0.85), R * 1.02, 0.07, x + 0.15 * L, yc, z, 'x', 28);
    for (const u of [-0.3, 0.3]) b.box(M.dark(), 0.2, R + 0.1, R * 1.5, x + u * L, y, z, 0, 0.03);
    couche(b, M.metal(), R * 0.16, s * 0.2, x + L / 2 + s * 0.08, yc, z, 'x', 10);
  }
  const h = haut(e, 1.2, 3.4, 0.11), w = s * 0.24;
  b.box(M.ceramic(a), w, h, s * 0.94, s * 0.36, y, 0, 0, 0.07);
  for (let i = 0; i < 4; i++) b.slab(M.dark(), w * 1.03, 0.05, s * 0.8, s * 0.36, y + h * (0.3 + i * 0.12), 0);
  b.slab(M.light(a), w * 1.04, 0.08, s * 0.84, s * 0.36, y + h * 0.84, 0);
  toitLong(o, Math.round(e.complexity * 3), w * 0.95, s * 0.9, s * 0.36, y + h, s);
}

// Îlot : damier de blocs de hauteurs inégales, séparés par des ruelles lumineuses.
function ilot(b, M, e, s, r, o) {
  const a = couleur(e), k = nombre(e.features.functions, 8, 8, 2, 4), H = haut(e, 1, 3.4, 0.11), y = socleBlanc(b, M, a, s), p = (s * 0.98) / k;
  b.slab(M.light(a, 0.55), s * 0.94, 0.05, s * 0.94, 0, y, 0);
  let premier = null;
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const x = -s * 0.49 + p * (i + 0.5), z = -s * 0.49 + p * (j + 0.5), h = H * (i + j ? 0.35 + r() * 0.6 : 1), w = p * 0.84;
    b.box((i + j) % 2 ? M.gunmetal() : M.ceramic(a), w, h, w, x, y, z, 0, 0.06);
    b.box((i + j) % 2 ? M.ceramic(a) : M.deep(), w * 0.7, 0.09, w * 0.7, x, y + h, z, 0, 0.03);
    b.slab(M.light(a, 0.8), w * 0.5, 0.06, 0.05, x, y + h * 0.8, z + w / 2);
    b.slab(M.light(a, 0.8), 0.05, 0.06, w * 0.5, x + w / 2, y + h * 0.8, z);
    premier ??= { x, z, y: y + h + 0.09, w: w * 0.7 };
  }
  o.toit(0, premier.w, premier.w, premier);
}

// ---- Routes / API ---------------------------------------------------------------------------------

// Mât de relais : un bras émetteur par route, étagés en hélice.
function mat(b, M, e, s, r) {
  const a = couleur(e), n = entre(e.features.routes || 3, 3, 14), H = haut(e, 2.8, 5.4, 0.12), R = s * 0.5;
  prisme(b, M.ceramic(a), R, 0.5, 0, 0, 0, 8);
  prisme(b, M.gunmetal(), R * 0.7, 0.4, 0, 0.5, 0, 8);
  b.ring(M.light(a), R * 0.72, 0.05, 0, 0.56, 0, 32);
  for (let i = 0; i < 4; i++) { const t = (i / 4) * TAU + Math.PI / 4; b.add(M.ceramic(a), new THREE.BoxGeometry(0.16, H * 0.5, 0.3), Math.cos(t) * R * 0.34, 0.8 + H * 0.24, -Math.sin(t) * R * 0.34, 0, t, 0.32); }
  b.cyl(M.metal(), R * 0.07, R * 0.16, H, 0, 0.8, 0, 12);
  for (let i = 0; i < n; i++) {
    const t = i * 2.4, y = 0.9 + H * (0.42 + (0.5 * i) / n), L = R * (0.72 - (0.3 * i) / n);
    b.add(M.metal(), new THREE.BoxGeometry(L, 0.06, 0.08), Math.cos(t) * L / 2, y, -Math.sin(t) * L / 2, 0, t, 0);
    b.add(M.ceramic(a), new THREE.BoxGeometry(0.14, 0.4, 0.26), Math.cos(t) * L, y, -Math.sin(t) * L, 0, t, 0);
    b.add(M.light(a), new THREE.BoxGeometry(0.05, 0.3, 0.16), Math.cos(t) * (L + 0.08), y, -Math.sin(t) * (L + 0.08), 0, t, 0);
  }
  b.sphere(M.light(a, 1.3), R * 0.13, 0, 0.8 + H, 0);
}

// Portail : grand anneau dressé entre deux piles, un plot d'accès par route le long du passage.
function portail(b, M, e, s, r) {
  const a = couleur(e), R = s * 0.4, y = socleBlanc(b, M, a, s), yc = Math.max(y + R * 0.92, R + s * 0.08), n = entre(e.features.routes || 3, 2, 12);
  const debout = (m, rayon, tube, seg = 48) => b.add(m, new THREE.TorusGeometry(rayon, tube, 10, seg), 0, yc, 0, 0, Math.PI / 2, 0);
  debout(M.ceramic(a), R, s * 0.075, 12); debout(M.metal(), R * 0.86, s * 0.03); debout(M.light(a, 1.1), R * 0.79, s * 0.018);
  for (const sg of [1, -1]) {
    b.box(M.ceramic(a), s * 0.34, R * 1.05, s * 0.16, 0, y, sg * s * 0.43, 0, 0.07);
    b.slab(M.light(a, 0.8), s * 0.36, 0.07, s * 0.12, 0, y + R * 0.86, sg * s * 0.43);
    b.box(M.gunmetal(), s * 0.7, 0.3, s * 0.16, 0, y, sg * s * 0.43, 0, 0.04);
  }
  b.slab(M.light(a, 0.5), s * 0.9, 0.04, s * 0.1, 0, y, 0);
  for (let i = 0; i < n; i++) {
    const x = -s * 0.44 + (s * 0.88 * (Math.floor(i / 2) + 0.5)) / Math.ceil(n / 2), z = (i % 2 ? 1 : -1) * s * 0.17;
    b.box(M.ceramic(a), 0.2, 0.34, 0.2, x, y, z, 0, 0.04); b.slab(M.light(a), 0.13, 0.04, 0.13, x, y + 0.34, z);
  }
}

// Radar : grande parabole inclinée sur un tambour, un créneau lumineux par route.
function radar(b, M, e, s, r) {
  const a = couleur(e), R = s * 0.5, n = entre(e.features.routes || 3, 3, 16), h = haut(e, 0.8, 2, 0.05);
  b.lathe(M.ceramic(a), [[0, 0], [R, 0], [R, 0.35], [R * 0.72, 0.5], [R * 0.64, h], [R * 0.5, h + 0.14], [0, h + 0.14]], 0, 0, 0, 40);
  for (let i = 0; i < n; i++) { const t = (i / n) * TAU; b.add(M.light(a), new THREE.BoxGeometry(0.07, 0.14, Math.min(0.4, R * 2.2 / n)), Math.cos(t) * R * 0.985, 0.19, -Math.sin(t) * R * 0.985, 0, t, 0); }
  b.cyl(M.metal(), R * 0.16, R * 0.24, R * 0.5, 0, h + 0.14, 0, 16);
  // La coupole vise le ciel, penchée d'un côté tiré au sort ; elle reste au-dessus de son tambour.
  const t = r() * TAU, axe = new THREE.Vector3(Math.cos(t) * 0.55, 1, -Math.sin(t) * 0.55).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axe);
  const pied = new THREE.Vector3(0, h + 0.14 + R * 0.46, 0), sur = (d) => pied.clone().addScaledVector(axe, d);
  const pose = (m, g, d) => { const p = sur(d); b.poser(m, g, p.x, p.y, p.z, q); };
  pose(M.ceramic(a), new THREE.LatheGeometry([[0, 0], [0.3, 0.03], [0.6, 0.15], [0.84, 0.34], [0.84, 0.39], [0.58, 0.21], [0.3, 0.09], [0, 0.06]].map(([x, y]) => new THREE.Vector2(x * R, y * R)), 40), 0);
  pose(M.light(a, 0.9), new THREE.TorusGeometry(R * 0.84, 0.035, 6, 48).rotateX(Math.PI / 2), R * 0.39);
  pose(M.metal(), new THREE.CylinderGeometry(0.035, 0.05, R * 0.6, 8), R * 0.34);
  pose(M.light(a, 1.3), new THREE.SphereGeometry(R * 0.09, 16, 10), R * 0.66);
}

// ---- Accès aux données ----------------------------------------------------------------------------

// Plateaux : pile de disques, un par paquet de requêtes, bras de lecture sur le côté.
function plateaux(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.sql, 6, 2, 3, 8), H = haut(e, 1, 3, 0.09), p = H / n, R = s * 0.46;
  const y = socleBlanc(b, M, a, s);
  b.cyl(M.light(a, 0.6), R * 0.78, R * 0.78, H, 0, y, 0, 40);
  for (let i = 0; i < n; i++) {
    b.lathe(i % 2 ? M.metal() : M.ceramic(a), [[0, 0], [R * 0.97, 0], [R, p * 0.18], [R, p * 0.5], [R * 0.97, p * 0.68], [0, p * 0.68]], 0, y + p * i + p * 0.16, 0, 48);
  }
  for (const [i, j] of [[1, 1], [-1, -1]]) {
    b.box(M.ceramic(a), s * 0.2, H + 0.25, s * 0.2, i * s * 0.42, y, j * s * 0.42, 0, 0.05);
    b.slab(M.light(a), s * 0.1, 0.05, s * 0.1, i * s * 0.42, y + H + 0.25, j * s * 0.42);
  }
  b.cyl(M.gunmetal(), R * 0.8, R * 0.86, 0.1, 0, y + H, 0, 40);
  b.ring(M.light(a, 0.7), R * 0.7, 0.025, 0, y + H + 0.1, 0, 40);
  o.toit(Math.round(e.complexity * 2), R * 1.05, R * 1.05, { y: y + H + 0.1 });
}

// Coffre : bloc massif à porte ronde des deux côtés, un verrou par paquet de requêtes.
function coffre(b, M, e, s, r, o) {
  const a = couleur(e), h = haut(e, 1.4, 3, 0.08), y = socleBlanc(b, M, a, s), w = s * 0.84, R = Math.min(h * 0.4, w * 0.4), n = nombre(e.features.sql, 6, 1, 4, 12);
  b.box(M.ceramic(a), w, h, s * 0.96, 0, y, 0, 0, 0.16);
  for (const sg of [1, -1]) for (const u of [1, -1]) b.box(M.gunmetal(), s * 0.14, h * 1.04, s * 0.14, sg * w * 0.45, y, u * s * 0.44, 0, 0.05);
  for (const sg of [1, -1]) {
    const x = sg * w / 2, yc = y + h * 0.5;
    couche(b, M.metal(), R, 0.14, x, yc, 0, 'x', 40);
    couche(b, M.light(a), R * 0.84, 0.16, x, yc, 0, 'x', 40);
    couche(b, M.gunmetal(), R * 0.76, 0.2, x, yc, 0, 'x', 40);
    couche(b, M.chrome(), R * 0.2, 0.3, x, yc, 0, 'x', 20);
    for (let i = 0; i < n; i++) { const t = (i / n) * TAU; couche(b, M.metal(), R * 0.07, 0.24, x, yc + Math.sin(t) * R * 0.55, Math.cos(t) * R * 0.55, 'x', 10); }
  }
  b.box(M.gunmetal(), w * 0.8, 0.1, s * 0.76, 0, y + h, 0, 0, 0.03);
  o.toit(Math.round(e.complexity * 4), w * 0.76, s * 0.7, { y: y + h + 0.1 });
}

// Processeur et ses piles mémoire : une pile par paquet de requêtes, de part et d'autre de la puce.
function memoire(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.sql, 6, 3, 1, 4), H = haut(e, 0.9, 2.6, 0.08), y = socleBlanc(b, M, a, s), p = (s * 0.96) / n;
  b.box(M.ceramic(a), s * 0.44, H * 0.7, s * 0.9, 0, y, 0, 0, 0.07);
  b.box(M.chrome(), s * 0.36, 0.08, s * 0.76, 0, y + H * 0.7, 0, 0, 0.03);
  for (const sg of [1, -1]) for (let i = 0; i < n; i++) {
    const x = sg * s * 0.37, z = -s * 0.48 + p * (i + 0.5), h = H * (0.6 + r() * 0.4), c = Math.max(3, Math.round(h / 0.22)), d = Math.min(p * 0.84, s * 0.6);
    for (let q = 0; q < c; q++) {
      b.slab(q % 2 ? M.deep() : M.ceramic(a), s * 0.21, (h / c) * 0.8, d, x, y + (h * q) / c, z);
      if (q % 2) b.slab(M.light(a, 0.8), s * 0.214, 0.035, d * 0.7, x, y + (h * (q + 0.35)) / c, z);
    }
    b.slab(M.light(a, 0.8), s * 0.12, 0.04, 0.05, sg * s * 0.24, y, z);
  }
  toitLong(o, Math.round(e.complexity * 3), s * 0.36, s * 0.72, 0, y + H * 0.7 + 0.08, s);
}

// ---- Tests ----------------------------------------------------------------------------------------

// Gyroscope : anneaux croisés autour d'une bille, une graduation par test sur la couronne.
function gyroscope(b, M, e, s, r) {
  const a = couleur(e), R = s * 0.4, n = entre(e.features.tests || 12, 6, 32), yc = 0.75 + R;
  b.lathe(M.ceramic(a), [[0, 0], [s * 0.52, 0], [s * 0.52, 0.28], [s * 0.4, 0.45], [s * 0.2, 0.5], [0, 0.5]], 0, 0, 0, 48);
  for (let i = 0; i < n; i++) { const t = (i / n) * TAU; b.add(M.light(a), new THREE.BoxGeometry(0.22, 0.04, 0.06), Math.cos(t) * s * 0.44, 0.42, -Math.sin(t) * s * 0.44, 0, t, 0); }
  for (const sg of [1, -1]) b.box(M.metal(), 0.16, yc - 0.3, 0.3, 0, 0.4, sg * R * 1.06, 0, 0.04);
  const t0 = r() * Math.PI;
  b.add(M.ceramic(a), new THREE.TorusGeometry(R, s * 0.035, 8, 56), 0, yc, 0, 0, Math.PI / 2, 0);
  b.add(M.metal(), new THREE.TorusGeometry(R * 0.84, s * 0.025, 8, 56), 0, yc, 0, 0.9, t0, 0);
  b.add(M.light(a, 0.9), new THREE.TorusGeometry(R * 0.7, s * 0.014, 8, 56), 0, yc, 0, 1.9, t0, 0);
  b.sphere(M.chrome(), R * 0.36, 0, yc, 0);
  b.ring(M.light(a), R * 0.37, 0.03, 0, yc, 0, 32);
}

// Accélérateur : tore de métal ceinturé d'aimants, un par paquet de tests, salle de mesure au centre.
function accelerateur(b, M, e, s, r) {
  const a = couleur(e), R = s * 0.39, t0 = s * 0.075, n = nombre(e.features.tests, 12, 1.5, 6, 18), h = haut(e, 1, 2.6, 0.07), y = socleBlanc(b, M, a, s);
  b.ring(M.metal(), R, t0, 0, y + t0 * 1.3, 0, 64);
  b.ring(M.light(a), R * 0.78, 0.035, 0, y + 0.05, 0, 48);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU, x = Math.cos(t) * R, z = -Math.sin(t) * R;
    b.box(i % 3 ? M.ceramic(a) : M.gunmetal(), t0 * 2.7, t0 * 2.9, Math.min(t0 * 1.8, (R * 4) / n), x, y, z, t, 0.03);
    b.slab(M.light(a, 0.9), t0 * 1.4, 0.04, 0.05, x, y + t0 * 2.9, z, t);
  }
  prisme(b, M.ceramic(a), s * 0.19, h, 0, y, 0, 8);
  b.cyl(M.light(a, 0.8), s * 0.18, s * 0.18, 0.1, 0, y + h, 0, 8);
  b.sphere(M.glass(), s * 0.17, 0, y + h + 0.1, 0, true);
}

// Serre d'essai : voûte de verre sur bancs d'éprouvettes, une travée par paquet de tests.
function serre(b, M, e, s, r) {
  const a = couleur(e), n = nombre(e.features.tests, 12, 4, 3, 8), R = s * 0.42, L = s * 0.98, y = socleBlanc(b, M, a, s), mur = haut(e, 0.3, 0.9, 0.02);
  for (const sg of [1, -1]) b.box(M.ceramic(a), s * 0.1, mur + 0.1, L, sg * R, y, 0, 0, 0.04);
  b.add(M.glass(), new THREE.CylinderGeometry(R, R, L, 24, 1, true, 0, Math.PI), 0, y + mur, 0, 0, Math.PI / 2, Math.PI / 2);
  for (let i = 0; i <= n; i++) b.add(M.ceramic(a), new THREE.TorusGeometry(R, 0.06, 6, 24, Math.PI), 0, y + mur, -L / 2 + (L * i) / n);
  couche(b, M.metal(), 0.06, L, 0, y + mur + R, 0, 'z', 8);
  for (let i = 0; i < n; i++) for (const sg of [1, -1]) {
    const z = -L / 2 + (L * (i + 0.5)) / n, h = R * (0.3 + r() * 0.4);
    b.box(M.gunmetal(), R * 0.5, mur, (L / n) * 0.6, sg * R * 0.42, y, z, 0, 0.03);
    b.cyl(M.light(a, 0.85), R * 0.1, R * 0.1, h, sg * R * 0.42, y + mur, z, 12);
  }
}

// ---- Tables ---------------------------------------------------------------------------------------

const remplissage = (e) => entre(Math.log10((e.features.rows || 10) + 1) / 7, 0.12, 0.96);

// Batterie de cuves de verre : autant que la table a de colonnes par paquets, niveau selon les lignes.
function batterie(b, M, e, s, r, o) {
  const a = couleur(e), k = (e.features.columns || 8) >= 12 ? 3 : 2, H = 1.1 + Math.min(32, e.features.columns || 8) * 0.06, plein = remplissage(e), p = (s * 0.94) / k, R = p * 0.38;
  const y = socleBlanc(b, M, a, s);
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const x = -s * 0.47 + p * (i + 0.5), z = -s * 0.47 + p * (j + 0.5);
    b.cyl(M.metal(), R * 1.12, R * 1.2, 0.18, x, y, z, 24);
    b.cyl(M.light(a, 0.75), R * 0.72, R * 0.72, H * entre(plein * (0.8 + r() * 0.3), 0.1, 0.97), x, y + 0.18, z, 20);
    b.cyl(M.glass(), R, R, H, x, y + 0.18, z, 24);
    b.lathe(M.ceramic(a), [[0, 0], [R * 1.14, 0], [R * 1.14, 0.14], [R * 0.7, 0.3], [0, 0.34]], x, y + 0.18 + H, z, 24);
  }
  for (let i = 0; i < k; i++) couche(b, M.metal(), 0.06, s * 0.9 - R, 0, y + H + 0.56, -s * 0.47 + p * (i + 0.5), 'x', 8);
  o.contacts(0.06);
}

// Sphère de stockage sur pilotis : l'anneau lumineux monte avec le nombre de lignes.
function sphere(b, M, e, s, r, o) {
  const a = couleur(e), R = s * 0.38, y = socleBlanc(b, M, a, s), yc = y + 0.5 + R, plein = remplissage(e), n = entre(e.features.columns || 8, 6, 14);
  b.sphere(M.ceramic(a), R, 0, yc, 0);
  for (let i = 0; i < n; i++) { const t = (i / n) * TAU; b.cyl(M.metal(), 0.06, 0.09, yc - y, Math.cos(t) * R * 0.98, y, -Math.sin(t) * R * 0.98, 8); }
  b.ring(M.metal(), R * 1.02, 0.08, 0, yc, 0, 48);
  const u = (plein * 2 - 1) * 0.8, rn = Math.sqrt(1 - u * u) * R;
  b.ring(M.light(a, 1.1), rn + 0.03, 0.06, 0, yc + u * R, 0, 48);
  b.ring(M.light(a, 0.6), s * 0.46, 0.035, 0, y + 0.03, 0, 48);
  b.cyl(M.gunmetal(), R * 0.26, R * 0.3, 0.2, 0, yc + R * 0.94, 0, 20);
  b.cyl(M.light(a, 0.9), R * 0.16, R * 0.16, 0.05, 0, yc + R * 0.94 + 0.2, 0, 16);
  o.contacts(0.06);
}

// Archives : meuble à tiroirs, un par colonne ; ceux du bas s'allument avec le nombre de lignes.
function archives(b, M, e, s, r, o) {
  const a = couleur(e), n = entre(e.features.columns || 8, 4, 32), k = n > 15 ? 4 : n > 8 ? 3 : 2, rangs = Math.ceil(n / k), dy = Math.min(0.46, 3.4 / rangs), H = rangs * dy, plein = remplissage(e);
  const y = socleBlanc(b, M, a, s), p = (s * 0.86) / k;
  b.box(M.gunmetal(), s * 0.72, H, s * 0.9, 0, y, 0, 0, 0.04);
  for (const sg of [1, -1]) for (let i = 0; i < n; i++) {
    const rang = Math.floor(i / k), z = -s * 0.43 + p * ((i % k) + 0.5), sort = r() < 0.2 ? 0.12 : 0;
    b.slab(M.ceramic(a), 0.2 + sort, dy * 0.8, p * 0.9, sg * (s * 0.37 + sort / 2), y + rang * dy + dy * 0.1, z);
    b.slab((rang + 0.5) / rangs <= plein ? M.light(a, 0.9) : M.dark(), 0.04, dy * 0.16, p * 0.46, sg * (s * 0.37 + sort + 0.11), y + rang * dy + dy * 0.42, z);
  }
  b.box(M.ceramic(a), s * 0.86, 0.16, s * 0.98, 0, y + H, 0, 0, 0.05);
  b.box(M.deep(), s * 0.6, 0.06, s * 0.74, 0, y + H + 0.16, 0, 0, 0.02);
  b.slab(M.light(a, 0.7), s * 0.06, 0.05, s * 0.6, 0, y + H + 0.22, 0);
  o.contacts(0.06);
}

// ---- Pages ----------------------------------------------------------------------------------------

// Écran : la page elle-même sur un pupitre incliné vers la rue — bandeau, menu, un bloc par paquet de lignes.
function ecran(b, M, e, s, r) {
  const a = couleur(e), sens = M.sens || 1, y = socleBlanc(b, M, a, s), h = haut(e, 0.9, 2.4, 0.07), w = s * 0.92, L = Math.hypot(w, h), pente = -sens * Math.atan2(h, w), n = entre(Math.round(e.lines / 70), 3, 9);
  const flanc = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, 0.1), new THREE.Vector2(-w / 2, h + 0.1)]);
  const g = new THREE.ExtrudeGeometry(flanc, { depth: s * 0.94, bevelEnabled: false }).translate(0, 0, -s * 0.47);
  b.add(M.ceramic(a), g, 0, y, 0, 0, sens < 0 ? Math.PI : 0, 0);
  // (u, v) : position sur l'écran, u du haut (0) vers le bas (1) de la page, v en largeur (−0,5..0,5).
  const bloc = (m, u, v, lu, lv, ep = 0.05) => b.add(m, new THREE.BoxGeometry(lu * L, ep, lv * s * 0.9), sens * (u - 0.5) * w, y + 0.1 + h * (1 - u) + 0.05, v * s * 0.9, 0, 0, pente);
  bloc(M.deep(), 0.5, 0, 0.96, 1, 0.08);
  bloc(M.light(a, 0.9), 0.09, 0, 0.07, 0.9, 0.12);
  bloc(M.ceramic(a), 0.54, -0.36, 0.72, 0.18, 0.14);
  for (let i = 0; i < n; i++) {
    const c = i % 2, l = Math.floor(i / 2), nl = Math.ceil(n / 2);
    bloc(r() < 0.35 ? M.light(a, 0.55) : M.metal(), 0.2 + (0.7 * (l + 0.5)) / nl, -0.07 + c * 0.36, (0.7 / nl) * 0.78, 0.32, 0.14);
  }
}

// Cloître : cadre blanc autour d'une cour lumineuse carrelée, une dalle par paquet de lignes.
function cloitre(b, M, e, s, r) {
  const a = couleur(e), h = haut(e, 0.7, 2, 0.06), y = socleBlanc(b, M, a, s), k = entre(Math.round(Math.sqrt(e.lines / 25)), 2, 5), t = s * 0.17, dedans = s * 0.62, p = dedans / k;
  for (const sg of [1, -1]) {
    b.box(M.ceramic(a), t, h, s, sg * (s - t) / 2, y, 0, 0, 0.06);
    b.box(M.ceramic(a), s - 2 * t, h * 0.72, t, 0, y, sg * (s - t) / 2, 0, 0.06);
    b.slab(M.deep(), t * 0.6, 0.03, s * 0.84, sg * (s - t) / 2, y + h, 0);
    b.slab(M.light(a, 0.8), t * 0.14, 0.05, s * 0.8, sg * (s - t) / 2, y + h + 0.03, 0);
    for (let i = 0; i < 6; i++) b.slab(M.dark(), 0.05, h * 0.5, s * 0.07, sg * (s / 2 + 0.01), y + h * 0.2, -s * 0.4 + i * s * 0.16);
  }
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const lum = r() < 0.45;
    b.box(lum ? M.light(a, 0.45) : M.gunmetal(), p * 0.86, h * (lum ? 0.22 : 0.3 + r() * 0.35), p * 0.86, -dedans / 2 + p * (i + 0.5), y, -dedans / 2 + p * (j + 0.5), 0, 0.03);
  }
}

// Pyramide tronquée à lanterne de verre : un degré par paquet de lignes.
function pyramide(b, M, e, s, r) {
  const a = couleur(e), n = entre(Math.round(Math.sqrt(e.lines) / 4), 3, 7), H = haut(e, 0.9, 2.6, 0.08), h = H / n; let y = socleBlanc(b, M, a, s);
  const largeur = (i) => s * (0.98 - (0.56 * i) / (n - 1));
  for (let i = 0; i < n; i++) {
    const w = largeur(i);
    b.box(i % 2 ? M.gunmetal() : M.ceramic(a), w, h, w, 0, y, 0, 0, 0.04);
    for (const sg of [1, -1]) { b.slab(M.light(a, 0.7), 0.04, 0.05, w * 0.8, sg * w / 2, y + h * 0.62, 0); b.slab(M.light(a, 0.7), w * 0.8, 0.05, 0.04, 0, y + h * 0.62, sg * w / 2); }
    y += h;
  }
  const w = largeur(n - 1) * 0.72;
  b.box(M.light(a, 0.7), w * 0.5, w * 0.4, w * 0.5, 0, y, 0, 0, 0.04);
  b.box(M.glass(), w, w * 0.62, w, 0, y, 0, 0, 0.05);
  for (const i of [1, -1]) for (const j of [1, -1]) b.box(M.ceramic(a), w * 0.1, w * 0.68, w * 0.1, i * w / 2, y, j * w / 2, 0, 0.02);
}

// ---- Composants d'interface -----------------------------------------------------------------------

const cellules = (e) => entre(3 + Math.round(((e.features.events || 0) + (e.features.dom || 0) + (e.features.fetch || 0)) / 3 + e.complexity * 5), 3, 9);

// Assemblage : cubes emboîtés sur une grille, comme des briques d'interface.
function assemblage(b, M, e, s, r) {
  const a = couleur(e), n = cellules(e), p = s * 0.32, u = Math.min(p, haut(e, 0.5, 1.3, 0.035)), y = socleBlanc(b, M, a, s);
  const cases = [...Array(9).keys()].map((c) => [r(), c]).sort((x, z) => x[0] - z[0]).map((c) => c[1]);
  for (let i = 0; i < n; i++) {
    const c = cases[i], x = ((c % 3) - 1) * p, z = (Math.floor(c / 3) - 1) * p, et = 1 + Math.floor(r() * (1.6 + e.complexity * 1.6));
    for (let q = 0; q < et; q++) {
      b.box((i + q) % 3 === 2 ? M.gunmetal() : M.ceramic(a), p * 0.92, u * 0.94, p * 0.92, x, y + q * u, z, 0, 0.07);
      for (const sg of [1, -1]) b.slab((i + q) % 2 ? M.light(a, 0.8) : M.deep(), 0.04, u * 0.4, p * 0.5, x + sg * p * 0.46, y + q * u + u * 0.26, z);
    }
    b.slab(M.light(a, 0.65), p * 0.5, 0.04, p * 0.5, x, y + et * u, z);
  }
}

// Capsules : rangées de modules couchés à hublot, une capsule par groupe d'évènements.
function capsules(b, M, e, s, r) {
  const a = couleur(e), n = entre(Math.ceil(cellules(e) / 2), 2, 5), y = socleBlanc(b, M, a, s), p = (s * 0.96) / n, R = Math.min(p * 0.43, s * 0.16), et = e.complexity > 0.45 ? 2 : 1;
  for (let q = 0; q < et; q++) for (let i = 0; i < n - q; i++) {
    const z = -s * 0.48 + p * (i + 0.5 + q * 0.5), yc = y + R + 0.08 + q * R * 1.75, L = s * 0.86 - R * 2;
    b.add(M.ceramic(a), new THREE.CapsuleGeometry(R, L, 6, 20), 0, yc, z, 0, 0, Math.PI / 2);
    for (const u of [-0.32, 0.32]) couche(b, M.gunmetal(), R * 1.05, 0.1, u * L, yc, z, 'x', 24);
    couche(b, M.light(a, 0.8), R * 1.03, L * 0.12, 0, yc, z, 'x', 24);
    for (const sg of [1, -1]) couche(b, M.light(a, 0.7), R * 0.42, 0.06, sg * (L / 2 + R * 0.93), yc, z, 'x', 16);
  }
  for (const sg of [1, -1]) b.box(M.gunmetal(), 0.18, R * 0.9, s * 0.96, sg * s * 0.24, y, 0, 0, 0.03);
}

// Ruche : alvéoles hexagonales de hauteurs inégales, une par groupe d'évènements ou d'appels.
function ruche(b, M, e, s, r) {
  const a = couleur(e), n = Math.min(7, cellules(e)), R = s * 0.18, H = haut(e, 0.6, 2, 0.055);
  prisme(b, M.gunmetal(), s * 0.55, 0.24, 0, 0, 0, 6);
  b.lathe(M.light(a, 0.7), [[s * 0.5, 0], [s * 0.53, 0], [s * 0.53, 0.05], [s * 0.5, 0.05]], 0, 0.24, 0, 6);
  for (let i = 0; i < n; i++) {
    const t = (i / 6) * TAU + Math.PI / 6, d = i === 6 ? 0 : s * 0.32, x = Math.cos(t) * d, z = Math.sin(t) * d, h = H * (0.4 + r() * 0.6);
    prisme(b, M.ceramic(a), R * 0.98, h, x, 0.24, z);
    prisme(b, M.light(a, r() < 0.6 ? 0.6 : 0.25), R * 0.7, 0.05, x, 0.24 + h, z);
    prisme(b, M.deep(), R * 0.42, 0.1, x, 0.24 + h, z);
  }
}

// ---- Feuilles de style ----------------------------------------------------------------------------

// Vague : lames dressées dont la crête ondule, une par paquet de lignes.
function vague(b, M, e, s, r) {
  const a = couleur(e), n = entre(Math.round(e.lines / 25), 8, 20), H = haut(e, 0.8, 2.4, 0.07), y = socleBlanc(b, M, a, s), p = (s * 0.96) / n, f = 1 + r() * 1.2, t0 = r() * TAU;
  for (let i = 0; i < n; i++) {
    const h = H * (0.62 + 0.38 * Math.sin(t0 + (i / n) * TAU * f)), z = -s * 0.48 + p * (i + 0.5);
    b.box(i % 4 === 3 ? M.gunmetal() : M.ceramic(a), s * 0.86, h, p * 0.52, 0, y, z, 0, 0.03);
    b.slab(M.light(a, 0.7), s * 0.8, 0.05, p * 0.24, 0, y + h, z);
  }
}

// Nuancier : plaques carrées empilées en éventail, une par paquet de lignes.
function nuancier(b, M, e, s, r) {
  const a = couleur(e), n = entre(Math.round(e.lines / 50), 5, 12), H = haut(e, 1, 3, 0.09), h = H / n, sens = r() < 0.5 ? 1 : -1, tour = 0.6 + r() * 0.6;
  let y = socleBlanc(b, M, a, s);
  // 0,74 de côté : la diagonale d'une plaque tournée tient encore dans l'emprise.
  for (let i = 0; i < n; i++) {
    const t = (sens * tour * i) / n * 1.6, w = s * (0.74 - (0.16 * i) / n);
    b.box(i % 3 === 2 ? M.metal() : M.ceramic(a), w, h * 0.7, w, 0, y, 0, t, 0.05);
    b.box(M.light(a, 0.65), w * 0.86, h * 0.3, w * 0.86, 0, y + h * 0.7, 0, t, 0.02);
    y += h;
  }
  b.box(M.gunmetal(), s * 0.5, 0.1, s * 0.5, 0, y, 0, sens * tour * 1.6, 0.03);
}

// Jardin d'anneaux : bassins concentriques sous une coupole de verre.
function bassin(b, M, e, s, r) {
  const a = couleur(e), n = entre(Math.round(e.lines / 90), 2, 5), R = s * 0.52, H = haut(e, 0.4, 1.2, 0.035);
  for (let i = 0; i < n; i++) {
    const R1 = R * (1 - (i * 0.6) / n), y = (H * i) / n;
    b.lathe(i % 2 ? M.gunmetal() : M.ceramic(a), [[0, y], [R1, y], [R1, y + H / n], [R1 * 0.97, y + H / n + 0.06], [0, y + H / n + 0.06]], 0, 0, 0, 56);
    b.ring(M.light(a, 0.8), R1 * 0.9, 0.035, 0, y + H / n + 0.07, 0, 56);
  }
  const y = H + 0.06, Rc = R * 0.42;
  for (let i = 0; i < 5; i++) { const t = (i / 5) * TAU + r(); b.cyl(M.light(a, 0.6), 0.05, 0.07, Rc * (0.35 + r() * 0.35), Math.cos(t) * Rc * 0.45, y, -Math.sin(t) * Rc * 0.45, 8); }
  b.sphere(M.glass(), Rc, 0, y, 0, true);
  b.ring(M.ceramic(a), Rc, 0.06, 0, y + 0.03, 0, 48);
}

// Les repères structurels priment sur le tirage et les modèles 3D. Le même seuil
// pilote le dessin et l'explication au survol de la légende.
export const REPERES = {
  class: ['methods', 12, fleche, texte('Spiral spire · methods', 'Flèche en spirale · méthodes')],
  table: ['foreignKeys', 2, relais, texte('Orbital disks · foreign keys', 'Disques orbitaux · clés étrangères')],
  component: ['events', 6, lotus, texte('Crystal lotus · events', 'Lotus de cristal · événements')],
  routes: ['routes', 8, arche, texte('Jump gate · routes', 'Porte de saut · routes')],
  test: ['tests', 20, silos, texte('Energy silos · tests', 'Silos énergétiques · tests')],
  functions: ['functions', 10, fusion, texte('Fusion reactor · functions', 'Réacteur à fusion · fonctions')],
};

// Un bâtiment regroupé (regroupement.js) porte la SOMME des traits de ses fichiers : le seuil se juge
// donc sur la moyenne par fichier. Sur la somme, 58 des 92 groupes de classes de kanboard étaient des
// flèches, contre 50 classes sur 632 prises une à une (23/12/2026) : le repère ne repérait plus rien.
function repere(e) {
  const regle = REPERES[e.kind];
  return regle && e.features?.[regle[0]] / (e.membres?.length || 1) >= regle[1] ? regle[2] : null;
}

// Embase commune et couronne d'énergie, en unités de la parcelle.
function embase(b, M, e, s, o) {
  const a = couleur(e), y = socleBlanc(b, M, a, s);
  prisme(b, M.metal(), s * 0.47, s * 0.09, 0, y, 0, 12);
  b.ring(M.light(a, 1.4), s * 0.39, s * 0.014, 0, y + s * 0.09, 0, 32);
  // Le centre reste libre pour les pièces en suspension. Les annexes de toit
  // (cheminées, pylônes et climatisation) occupent les quatre angles du socle.
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    if (!M.toit.length) break;
    const x = dx * s * 0.405, z = dz * s * 0.405;
    b.slab(M.metal(), s * 0.18, s * 0.08, s * 0.18, x, y, z);
    o.toit(0, s * 0.18, s * 0.18, { x, y: y + s * 0.08, z, k: Math.min(1, s * 0.16) });
  }
  return y + s * 0.09;
}

function fleche(b, M, e, s, r, o) {
  const y = embase(b, M, e, s, o), n = nombre(e.features.methods, 12, 2, 6, 14);
  const h = s * (1.1 + n * 0.06), feu = M.light(couleur(e), 1.7);
  b.cyl(M.gunmetal(), s * 0.025, s * 0.19, h, 0, y, 0, 8);
  for (let i = 0; i < 4; i++) {
    const t = i * TAU / 4;
    b.cyl(feu, s * 0.012, s * 0.025, h, s * 0.14 * Math.cos(t), y, s * 0.14 * Math.sin(t), 6);
  }
  for (let i = 0; i < n; i++) {
    const t = i * TAU / 8, x = s * 0.3 * Math.cos(t), z = -s * 0.3 * Math.sin(t), v = y + h * (0.09 + 0.8 * i / n);
    b.slab(M.metal(), s * 0.42, s * 0.035, s * 0.22, x * 0.8, v, z * 0.8, t);
    b.slab(feu, s * 0.26, s * 0.014, s * 0.19, x, v + s * 0.035, z, t);
    b.slab(M.ceramic(), s * 0.22, s * 0.02, s * 0.15, x, v + s * 0.049, z, t);
    b.slab(M.dark(), s * 0.17, s * 0.01, s * 0.11, x, v + s * 0.069, z, t);
  }
}

function relais(b, M, e, s, r, o) {
  const y = embase(b, M, e, s, o), n = nombre(e.features.columns, 12, 4, 3, 7);
  const feu = M.light(couleur(e), 1.6), k = Math.min(8, e.features.foreignKeys);
  b.cyl(feu, s * 0.03, s * 0.06, s * (0.26 * n + 0.1), 0, y, 0, 12);
  for (let i = 0; i < n; i++) {
    const v = y + s * (0.17 + i * 0.26), R = s * (0.29 + 0.045 * (i % 2));
    b.cyl(M.gunmetal(), R, R * 0.9, s * 0.09, 0, v, 0, 32);
    b.ring(feu, R, s * 0.016, 0, v + s * 0.06, 0, 32);
    b.cyl(M.ceramic(), R, R, s * 0.027, 0, v + s * 0.09, 0, 32);
    b.ring(M.metal(), R * 0.72, s * 0.02, 0, v + s * 0.12, 0, 32);
    b.cyl(M.dark(), R * 0.66, R * 0.66, s * 0.015, 0, v + s * 0.12, 0, 24);
    for (let j = 0; j < 12; j++) {
      const t = TAU * j / 12;
      b.slab(M.metal(), s * 0.045, s * 0.09, s * 0.032, R * Math.cos(t), v, -R * Math.sin(t), t);
    }
  }
  for (let i = 0; i < k; i++) {
    const t = TAU * i / k, x = s * 0.433 * Math.cos(t), z = -s * 0.433 * Math.sin(t), v = y + s * (0.22 + 0.26 * (i % n));
    b.slab(feu, s * 0.17, s * 0.014, s * 0.014, x * 0.82, v, z * 0.82, t);
    prisme(b, M.metal(), s * 0.065, s * 0.15, x, v - s * 0.07, z);
    b.cyl(feu, s * 0.045, s * 0.045, s * 0.035, x, v + s * 0.08, z, 6);
  }
  o.contacts(0.06);
}

function lotus(b, M, e, s, r, o) {
  const y = embase(b, M, e, s, o), n = nombre(e.features.events, 6, 2, 4, 10), feu = M.light(couleur(e), 0.64);
  for (let i = 0; i < n; i++) {
    const t = TAU * i / n, h = s * (i % 2 ? 0.62 : 0.84);
    const x = s * 0.31 * Math.cos(t), z = -s * 0.31 * Math.sin(t);
    for (const [mat, largeur, epaisseur] of [[M.ceramic(), 0.145, 0.046], [feu, 0.115, 0.055], [M.glass(), 0.095, 0.065]]) {
      const g = new THREE.OctahedronGeometry(1).scale(s * epaisseur, h / 2, s * largeur);
      g.rotateZ(-0.41).rotateY(t);
      b.add(mat, g, x, y + h * 0.46, z);
    }
  }
  b.cyl(feu, s * 0.012, s * 0.09, s * 0.63, 0, y, 0, 8);
  b.add(feu, new THREE.OctahedronGeometry(s * 0.16).scale(1, 1.6, 1), 0, y + s * 0.87, 0);
  b.ring(M.chrome(), s * 0.2, s * 0.014, 0, y + s * 0.87, 0, 32);
}

function arche(b, M, e, s, r, o) {
  const y = embase(b, M, e, s, o), v = y + s * 0.74, n = nombre(e.features.routes, 8, 1, 8, 24);
  const feu = M.light(couleur(e), 2.2);
  for (const signe of [-1, 1]) b.cyl(M.ceramic(), s * 0.055, s * 0.14, s * 0.57, 0, y, signe * s * 0.4, 6);
  for (const [mat, R, tube] of [[M.metal(), 0.46, 0.075], [feu, 0.38, 0.03], [feu, 0.13, 0.015]]) {
    b.add(mat, new THREE.TorusGeometry(R * s, tube * s, 8, 48), 0, v, 0, 0, Math.PI / 2);
  }
  for (let i = 0; i < n; i++) {
    const t = TAU * i / n;
    b.add(M.ceramic(), new THREE.TorusGeometry(s * 0.47, s * 0.082, 6, 5, TAU * 0.8 / n), 0, v, 0, t, Math.PI / 2);
    b.add(feu, new THREE.BoxGeometry(s * 0.05, s * 0.25, s * 0.024), 0, v + s * 0.255 * Math.cos(t), s * 0.255 * Math.sin(t), t);
  }
}

function silos(b, M, e, s, r, o) {
  const y = embase(b, M, e, s, o), n = nombre(e.features.tests, 20, 5, 4, 9);
  for (let i = 0; i <= n; i++) {
    const t = TAU * i / n, R = i ? s * 0.095 : s * 0.15, h = s * (i ? 0.45 + (i % 3) * 0.22 : 1.35);
    const x = i ? s * 0.39 * Math.cos(t) : 0, z = i ? s * 0.39 * Math.sin(t) : 0;
    prisme(b, M.gunmetal(), R, h * 0.6, x, y, z);
    b.cyl(M.light(couleur(e), 0.64), R * 0.56, R * 0.56, h * 0.4, x, y + h * 0.6, z, 6);
    for (const f of [0.55, 1]) prisme(b, M.ceramic(), R, s * 0.05, x, y + h * f, z);
    b.cyl(M.dark(), R * 0.72, R * 0.72, s * 0.01, x, y + h + s * 0.05, z, 6);
  }
}

function fusion(b, M, e, s, r, o) {
  const y = embase(b, M, e, s, o), v = y + s * 0.61, feu = M.light(couleur(e), 0.88);
  const n = nombre(e.features.functions, 10, 4, 3, 8);
  b.cyl(feu, s * 0.035, s * 0.07, s * 0.61, 0, y, 0, 12);
  b.add(feu, new THREE.IcosahedronGeometry(s * 0.18, 1), 0, v, 0);
  b.add(M.gunmetal(), new THREE.IcosahedronGeometry(s * 0.204, 0), 0, v, 0);
  for (const signe of [-1, 1]) {
    for (const [mat, R, tube] of [[M.metal(), 0.46, 0.038], [feu, 0.412, 0.012]]) {
      b.add(mat, new THREE.TorusGeometry(s * R, s * tube, 8, 48), 0, v, 0, Math.PI / 2 + signe * 0.68);
    }
  }
  for (let i = 0; i < n; i++) {
    const t = TAU * i / n, x = s * 0.42 * Math.cos(t), z = s * 0.42 * Math.sin(t);
    b.cyl(M.metal(), s * 0.035, s * 0.08, s * 0.29, x, y, z, 6);
    b.cyl(feu, s * 0.018, s * 0.035, s * 0.07, x, y + s * 0.29, z, 6);
  }
}

// null : le bâtiment d'origine du genre (kit.js), qui garde sa part du tirage.
export const SILHOUETTES = {
  class: [null, gradins, jumelles, orgues],
  functions: [null, atelier, cuverie, ilot],
  routes: [null, mat, portail, radar],
  model: [null, plateaux, coffre, memoire],
  test: [null, gyroscope, accelerateur, serre],
  table: [null, batterie, sphere, archives],
  page: [null, ecran, cloitre, pyramide],
  component: [null, assemblage, capsules, ruche],
  style: [null, vague, nuancier, bassin],
};

// Silhouette d'un élément, tirée de son identifiant ; null : bâtiment d'origine du genre.
export function choisirSilhouette(e) {
  const forme = repere(e);
  if (forme) return forme;
  const liste = SILHOUETTES[e.kind];
  return liste ? liste[Math.floor(seeded(e.id + ':silhouette')() * liste.length)] : null;
}

// Vrai si l'élément garde sa pièce 3D quand elle existe. Sinon il prend sa silhouette : trois bâtiments
// sur huit, tirés de l'identifiant (une moitié, moins ceux dont la silhouette est celle d'origine).
export function gardePiece(e) {
  if (repere(e)) return false;
  return !choisirSilhouette(e) || seeded(e.id + ':piece')() < 0.5;
}
