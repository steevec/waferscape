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

// ---- Tests ----------------------------------------------------------------------------------------

// Caissons : de gros volumes d'essai bombés, soudés dans un même corps blindé, un par paquet de tests
// (planche ChatGPT du 23/12/2026). Ils remplacent une serre d'éprouvettes lumineuses : de loin, le
// verre disparaissait et il ne restait qu'un bouquet de bâtons verts.
function caissons(b, M, e, s, r) {
  const a = couleur(e), n = nombre(e.features.tests, 12, 4, 3, 5), H = haut(e, 0.9, 1.6, 0.03), y = socleBlanc(b, M, a, s), t0 = r() * TAU;
  const D = s * 0.27, R = Math.min(s * 0.25, D * Math.sin(Math.PI / n) * 1.1);
  b.lathe(M.deep(), [[0, 0], [s * 0.45, 0], [s * 0.4, H * 0.76], [s * 0.3, H * 0.84], [0, H * 0.84]], 0, y, 0, 32);
  b.ring(M.light(a), s * 0.475, s * 0.012, 0, y + 0.04, 0, 48);
  for (let i = 0; i < n; i++) {
    const t = t0 + (TAU * i) / n, x = Math.cos(t) * D, z = -Math.sin(t) * D;
    // Plaque de blindage devant chaque caisson, fente lumineuse dans la gorge qui la sépare de la suivante.
    const plaque = (mat, c, large, ep, d, h) => b.box(mat, s * ep, H * h, large, Math.cos(c) * d, y + H * 0.04, -Math.sin(c) * d, c, 0.04);
    plaque(M.ceramic(a), t, s * 0.62 * Math.sin(Math.PI / n), 0.1, s * 0.41, 0.76);
    plaque(M.light(a, 1.1), t + Math.PI / n, s * 0.05, 0.04, s * 0.44, 0.6);
    b.cyl(M.ceramic(a), R, R, H * 0.4, x, y + H * 0.6, z, 28);
    b.cyl(M.light(a), R * 1.02, R * 1.02, s * 0.022, x, y + H, z, 28);
    b.sphere(M.ceramic(a), R, x, y + H + s * 0.022, z, true);
    b.cyl(M.gunmetal(), R * 0.36, R * 0.44, s * 0.03, x, y + H + R + s * 0.005, z, 20);
  }
  b.cyl(M.light(a, 0.9), D * 0.3, D * 0.3, H * 0.25, 0, y + H * 0.75, 0, 16);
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

// ---- Feuilles de style ----------------------------------------------------------------------------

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

// ---- Pièces de la carte mère ----------------------------------------------------------------------
// Dessinées d'après l'image de référence du projet : composants d'ordinateur agrandis à l'échelle d'une
// ville, coques blanches, capots gunmetal, aluminium, lumière bleue ou ambrée en petites touches.
const DORE = '#ffb75a', BLEU = '#2fa2ff';

// Grille de ventilation posée à plat : fond sombre et lamelles dans le sens x.
function grille(b, M, w, d, x, y, z, n = 5) {
  b.slab(M.deep(), w, 0.03, d, x, y, z);
  for (let i = 0; i < n; i++) b.slab(M.metal(), w * 0.94, 0.06, (d / n) * 0.4, x, y, z + d * ((i + 0.5) / n - 0.5));
}
// Condensateur en aluminium brossé : manchon sombre au pied, couvercle fendu.
function condensateur(b, M, R, h, x, y, z, seg = 24) {
  const c = R * 0.14;
  b.lathe(M.gunmetal(), [[0, 0], [R * 1.08, 0], [R * 1.08, h * 0.12], [0, h * 0.12]], x, y, z, seg);
  b.lathe(M.metal(), [[0, h * 0.1], [R, h * 0.1], [R, h * 0.76], [R * 0.93, h * 0.79], [R * 0.93, h * 0.82], [R, h * 0.85], [R, h - c], [R - c, h], [0, h]], x, y, z, seg);
  b.slab(M.deep(), R * 1.3, 0.015, R * 0.1, x, y + h, z);
  b.slab(M.deep(), R * 0.1, 0.015, R * 1.3, x, y + h, z);
}
// Barrette dressée : circuit sombre, puces en façade, peigne doré au pied, liseré lumineux en tête.
function barrette(b, M, a, w, h, ep, x, y, z, puces) {
  b.box(M.gunmetal(), w, h, ep, x, y, z, 0, 0.03);
  b.slab(M.light(DORE, 0.3), w * 0.88, h * 0.09, ep * 1.12, x, y, z);
  // Chant : un peigne de contacts dorés, une lampe ambrée au-dessus.
  for (const sg of [1, -1]) {
    for (let i = 0; i < 8; i++) b.slab(M.light(DORE, 0.3), 0.06, h * 0.028, ep * 0.6, x + sg * w * 0.505, y + h * (0.3 + i * 0.05), z);
    b.slab(M.light(DORE, 0.9), 0.06, h * 0.08, ep * 0.45, x + sg * w * 0.52, y + h * 0.88, z);
  }
  for (let i = 0; i < puces; i++) b.slab(M.dark(), (w * 0.62) / puces, h * 0.44, ep * 1.4, x + w * 0.86 * ((i + 0.5) / puces - 0.5), y + h * 0.27, z);
  b.box(M.ceramic(a), w * 1.03, h * 0.12, ep * 1.5, x, y + h * 0.84, z, 0, 0.03);
  b.slab(M.light(a, 0.9), w * 0.94, 0.05, ep * 0.6, x, y + h * 0.96, z);
}

// Processeur : capot métallique à gradins sur un support, peigne de broches dorées sur les quatre côtés
// (une paire par paquet de méthodes), emblème lumineux au centre.
function processeur(b, M, e, s, r, o) {
  const a = couleur(e), n = 3 * nombre(e.features.methods, 12, 4, 3, 6), h = haut(e, 0.8, 2, 0.06);
  const y = socleBlanc(b, M, a, s, 0.2);
  b.box(M.deep(), s * 0.84, h * 0.62, s * 0.84, 0, y, 0, 0, 0.04);
  for (let i = 0; i < n; i++) for (const sg of [1, -1]) {
    const u = s * 0.72 * ((i + 0.5) / n - 0.5), l = (s * 0.72 * 0.45) / n;
    b.slab(M.light(DORE, 0.22), s * 0.06, h * 0.58, l, sg * s * 0.44, y, u);
    b.slab(M.light(DORE, 0.22), l, h * 0.58, s * 0.06, u, y, sg * s * 0.44);
  }
  // Quatre montants blancs aux angles, fente ambrée ; muret bas devant les broches.
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    b.box(M.ceramic(a), s * 0.17, h * 0.72, s * 0.17, sx * s * 0.425, y, sz * s * 0.425, 0, 0.05);
    b.slab(M.light(DORE, 0.8), s * 0.02, h * 0.36, s * 0.05, sx * s * 0.512, y + h * 0.16, sz * s * 0.425);
  }
  for (const sg of [1, -1]) {
    b.box(M.ceramic(a), s * 0.05, h * 0.16, s * 0.6, sg * s * 0.5, y, 0, 0, 0.02);
    b.box(M.ceramic(a), s * 0.6, h * 0.16, s * 0.05, 0, y, sg * s * 0.5, 0, 0.02);
  }
  b.box(M.dark(), s * 0.86, h * 0.2, s * 0.86, 0, y + h * 0.66, 0, 0, 0.06);
  b.box(M.metal(), s * 0.76, h * 0.14, s * 0.76, 0, y + h * 0.84, 0, 0, 0.05);
  const yt = y + h * 0.98;
  for (const sg of [1, -1]) {
    b.slab(M.light(a, 1), s * 0.26, 0.03, s * 0.018, 0, yt, sg * s * 0.13);
    b.slab(M.light(a, 1), s * 0.018, 0.03, s * 0.26, sg * s * 0.13, yt, 0);
  }
  b.slab(M.light(a, 1), s * 0.09, 0.03, s * 0.09, 0, yt, 0);
  o.toit(0, s * 0.7, s * 0.14, { y: yt, z: s * 0.29, k: entre(s * 0.13, 0.35, 0.9) });
}

// Barrettes : des cartes dressées côte à côte, une par paquet de méthodes.
function barrettes(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.methods, 8, 3, 3, 6), h = haut(e, 1.1, 3.2, 0.085), y = socleBlanc(b, M, a, s);
  for (let i = 0; i < n; i++) barrette(b, M, a, s * 0.92, h * (0.88 + 0.12 * r()), (s * 0.3) / n, 0, y, s * 0.88 * ((i + 0.5) / n - 0.5), 5);
  for (const sg of [1, -1]) b.box(M.ceramic(a), s * 0.08, h * 0.45, s * 0.92, sg * s * 0.48, y, 0, 0, 0.04);
}

// Blocs : deux rangées de boîtiers d'aluminium à contacts dorés entre deux joues blanches, une paire par
// paquet de méthodes.
function blocs(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.methods, 8, 3, 3, 5), h = haut(e, 0.8, 2.4, 0.07), y = socleBlanc(b, M, a, s), p = (s * 0.8) / n;
  // Deux joues blanches ouvertes d'une grille ambrée tiennent les deux rangées.
  for (const sg of [1, -1]) {
    b.box(M.ceramic(a), s * 0.92, h * 0.88, s * 0.07, 0, y, sg * s * 0.445, 0, 0.05);
    b.slab(M.deep(), s * 0.5, h * 0.3, 0.05, 0, y + h * 0.28, sg * s * 0.481);
    b.slab(M.light(DORE, 0.9), s * 0.46, h * 0.07, 0.05, 0, y + h * 0.3, sg * s * 0.487);
  }
  b.box(M.gunmetal(), s * 0.08, h * 0.8, s * 0.82, 0, y, 0, 0, 0.03);
  for (const sg of [1, -1]) for (let i = 0; i < n; i++) {
    const x = sg * s * 0.25, z = p * (i - (n - 1) / 2), f = sg * s * 0.451;
    b.box(M.dark(), s * 0.4, h * 0.92, p * 0.86, x, y, z, 0, 0.04);
    b.box(M.metal(), s * 0.38, h * 0.08, p * 0.8, x, y + h * 0.92, z, 0, 0.03);
    b.slab(M.light(i % 3 ? DORE : a, 0.9), 0.05, h * 0.06, p * 0.4, f, y + h * 0.74, z);
    for (let q = 0; q < 4; q++) b.slab(M.light(DORE, 0.3), 0.07, h * 0.2, p * 0.08, f, y + h * 0.06, z + p * 0.14 * (q - 1.5));
  }
  o.toit(1, s * 0.34, s * 0.7, { x: s * 0.25, y: y + h, z: 0, k: entre(s * 0.12, 0.35, 0.9) });
}

// Radiateur : des ailettes d'aluminium entre une semelle et un capot, une par fonction.
function radiateur(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.functions, 10, 1.2, 9, 16), h = haut(e, 1, 2.6, 0.075), y = socleBlanc(b, M, a, s);
  b.box(M.gunmetal(), s * 0.94, h * 0.16, s * 0.94, 0, y, 0, 0, 0.04);
  b.slab(M.light(a, 0.9), s * 0.96, 0.06, s * 0.96, 0, y + h * 0.16, 0);
  b.box(M.deep(), s * 0.8, h * 0.62, s * 0.86, 0, y + h * 0.2, 0, 0, 0.04);
  for (let i = 0; i < n; i++) b.box(M.metal(), s * 0.94, h * 0.62, (s * 0.4) / n, 0, y + h * 0.2, s * 0.9 * ((i + 0.5) / n - 0.5), 0, 0.02);
  // Capot d'aluminium à cadre blanc, posé sur les ailettes : elles ne dépassent que sur les flancs.
  b.box(M.ceramic(a), s * 0.9, h * 0.12, s * 0.98, 0, y + h * 0.82, 0, 0, 0.05);
  b.box(M.dark(), s * 0.74, h * 0.08, s * 0.82, 0, y + h * 0.92, 0, 0, 0.03);
  b.slab(M.light(a, 0.9), s * 0.02, 0.03, s * 0.3, s * 0.41, y + h * 0.94, 0);
  // Tôle perforée : des rangées de fentes sombres.
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) b.slab(M.deep(), s * 0.025, 0.02, s * 0.075, s * 0.66 * ((i + 0.5) / 9 - 0.5), y + h, s * 0.76 * ((j + 0.5) / 7 - 0.5));
  o.toit(0, s * 0.7, s * 0.78, { y: y + h, k: entre(s * 0.12, 0.35, 0.9) });
}

// Turbine : un ventilateur caréné, bas et large ; une pale par fonction.
function turbine(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.functions, 9, 1, 7, 15), h = entre(haut(e, 0.6, 1.8, 0.05), s * 0.22, s * 0.6), y = socleBlanc(b, M, a, s), R = s * 0.49;
  b.lathe(M.ceramic(a), [[R * 0.8, 0], [R, 0], [R, h * 0.8], [R * 0.95, h], [R * 0.84, h], [R * 0.8, h * 0.9]], 0, y, 0, 48);
  b.cyl(M.deep(), R * 0.8, R * 0.8, h * 0.3, 0, y, 0, 40);
  b.ring(M.light(a, 1), R * 0.78, 0.035, 0, y + h * 0.86, 0, 48);
  for (let i = 0; i < n; i++) {
    const t = (TAU * i) / n;
    b.add(M.metal(), new THREE.BoxGeometry(R * 0.52, 0.04, R * 0.26), Math.cos(t) * R * 0.5, y + h * 0.62, -Math.sin(t) * R * 0.5, 0.5, t, 0);
  }
  b.cyl(M.dark(), R * 0.25, R * 0.28, h * 0.6, 0, y + h * 0.3, 0, 28);
  b.cyl(M.light(a, 0.9), R * 0.11, R * 0.11, 0.04, 0, y + h * 0.9, 0, 20);
  for (const x of [1, -1]) for (const z of [1, -1]) condensateur(b, M, s * 0.055, h * 0.55, x * s * 0.46, y, z * s * 0.46, 14);
}

// Hub de connecteurs : une embase carrée d'où sortent des prises dorées sur les quatre faces, une par
// route, autour d'un commutateur capoté.
function hub(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.routes, 8, 4, 2, 5), h = haut(e, 0.8, 2, 0.06), y = socleBlanc(b, M, a, s), p = (s * 0.86) / n;
  b.box(M.ceramic(a), s * 0.74, h * 0.62, s * 0.74, 0, y, 0, 0, 0.08);
  for (let i = 0; i < n; i++) for (let f = 0; f < 4; f++) {
    const u = p * (i - (n - 1) / 2), t = (f * Math.PI) / 2, ct = Math.cos(t), st = Math.sin(t);
    const pose = (mat, l, hh, w, d, yy) => b.slab(mat, l, hh, w, ct * d + st * u * 0.86, y + yy, -st * d + ct * u * 0.86, t);
    pose(M.gunmetal(), s * 0.2, h * 0.42, p * 0.66, s * 0.44, 0);
    pose(M.light(DORE, 0.45), s * 0.03, h * 0.16, p * 0.44, s * 0.535, h * 0.1);
    pose(M.light(a, 0.9), s * 0.12, 0.04, p * 0.16, s * 0.45, h * 0.42);
  }
  b.box(M.dark(), s * 0.5, h * 0.3, s * 0.5, 0, y + h * 0.62, 0, 0, 0.07);
  b.ring(M.light(a, 1.1), s * 0.17, 0.035, 0, y + h * 0.92, 0, 32);
  b.cyl(M.metal(), s * 0.12, s * 0.14, h * 0.1, 0, y + h * 0.92, 0, 28);
}

// Prises : des rangées de ports ouverts vers la rue, une rangée par paquet de routes.
function prises(b, M, e, s, r) {
  const a = couleur(e), n = nombre(e.features.routes, 6, 4, 2, 4), h = haut(e, 1, 2.4, 0.07), y = socleBlanc(b, M, a, s);
  for (let i = 0; i < n; i++) {
    const z = s * 0.94 * ((i + 0.5) / n - 0.5), w = (s * 0.94) / n, hi = h * (1 - 0.16 * (i % 2));
    b.box(i % 2 ? M.dark() : M.ceramic(a), s * 0.94, hi, w * 0.86, 0, y, z, 0, 0.05);
    for (const sg of [1, -1]) {
      b.slab(M.deep(), 0.06, hi * 0.5, w * 0.6, sg * s * 0.475, y + hi * 0.26, z);
      b.slab(M.light(DORE, 0.5), 0.08, hi * 0.1, w * 0.44, sg * s * 0.475, y + hi * 0.34, z);
    }
    for (let q = 0; q < 4; q++) b.slab(M.light(a, 0.85), s * 0.1, 0.05, w * 0.22, s * 0.8 * ((q + 0.5) / 4 - 0.5), y + hi, z);
  }
}

// Commutateur : un boîtier bas, deux rangées de voyants, trois antennes courtes à l'arrière.
function commutateur(b, M, e, s, r) {
  const a = couleur(e), n = nombre(e.features.routes, 6, 1, 4, 10), h = haut(e, 0.8, 1.9, 0.055), y = socleBlanc(b, M, a, s);
  b.box(M.ceramic(a), s * 0.96, h * 0.7, s * 0.8, 0, y, 0, 0, 0.1);
  b.box(M.gunmetal(), s * 0.8, h * 0.18, s * 0.62, 0, y + h * 0.7, 0, 0, 0.05);
  for (let i = 0; i < n; i++) for (const sg of [1, -1]) {
    const x = s * 0.72 * ((i + 0.5) / n - 0.5);
    b.slab(M.deep(), (s * 0.5) / n, h * 0.3, 0.06, x, y + h * 0.2, sg * s * 0.405);
    b.slab(M.light(a, 0.9), (s * 0.34) / n, 0.04, s * 0.1, x, y + h * 0.88, sg * s * 0.2);
  }
  for (const x of [-0.3, 0, 0.3]) b.cyl(M.dark(), s * 0.02, s * 0.035, h * 0.9, x * s, y + h * 0.7, -s * 0.34, 12);
}

// Banc de mémoire : deux rangées de six barrettes couchées, à cellules bleues.
function bancBleu(b, M, e, s, r, o) {
  const a = couleur(e), n = 6, h = haut(e, 0.7, 1.6, 0.045), y = socleBlanc(b, M, a, s), p = (s * 0.94) / n;
  b.box(M.gunmetal(), s * 0.98, h * 0.2, s * 0.98, 0, y, 0, 0, 0.04);
  for (let i = 0; i < n; i++) for (const x of [-0.09, 0.3]) {
    const z = p * (i - (n - 1) / 2);
    b.box(M.gunmetal(), s * 0.35, h * 0.55, p * 0.78, x * s, y + h * 0.2, z, 0, 0.03);
    b.slab(M.light(BLEU, 0.55), s * 0.27, 0.04, p * 0.46, x * s, y + h * 0.75, z);
    for (const u of [-0.09, 0, 0.09]) b.slab(M.deep(), s * 0.012, 0.05, p * 0.46, (x + u) * s, y + h * 0.75, z);
    for (const sg of [1, -1]) b.slab(M.metal(), s * 0.35, 0.06, p * 0.07, x * s, y + h * 0.75, z + sg * p * 0.32);
    if (x > 0) b.slab(M.light(DORE, 0.8), s * 0.01, h * 0.08, p * 0.4, s * 0.48, y + h * 0.28, z);
  }
  // Dosseret blanc ventilé, liseré à la couleur du genre.
  b.box(M.ceramic(a), s * 0.17, h, s, -s * 0.41, y, 0, 0, 0.05);
  for (let i = 0; i < 9; i++) b.slab(M.deep(), 0.03, h * 0.14, s * 0.05, -s * 0.325, y + h * 0.8, s * 0.86 * ((i + 0.5) / 9 - 0.5));
  b.slab(M.light(a, 1), s * 0.025, 0.04, s * 0.7, -s * 0.41, y + h, 0);
}

// Tubes : des lampes à filament ambré sur une embase blanche, une par paquet de tests.
function tubes(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.tests, 20, 8, 3, 6), h = haut(e, 1.2, 3, 0.085), y = socleBlanc(b, M, a, s), R = s * (n > 4 ? 0.13 : 0.165);
  b.box(M.ceramic(a), s * 0.96, h * 0.16, s * 0.96, 0, y, 0, 0, 0.07);
  for (let i = 0; i < n; i++) {
    const t = (TAU * (i + 0.5)) / n, x = Math.cos(t) * s * 0.3, z = -Math.sin(t) * s * 0.3, yb = y + h * 0.16;
    b.cyl(M.gunmetal(), R * 1.05, R * 1.15, h * 0.14, x, yb, z, 24);
    b.lathe(M.glass(), [[R * 0.92, 0], [R * 0.92, h * 0.48], [R * 0.7, h * 0.6], [R * 0.3, h * 0.66], [0, h * 0.67], [0, h * 0.64], [R * 0.86, h * 0.46], [R * 0.86, 0]], x, yb + h * 0.14, z, 24);
    b.cyl(M.light('#ff9a3c', 1), R * 0.26, R * 0.34, h * 0.4, x, yb + h * 0.16, z, 14);
    for (const k of [0.12, 0.28, 0.44]) b.cyl(M.metal(), R * 0.6, R * 0.6, 0.03, x, yb + h * (0.14 + k), z, 18);
    b.ring(M.light(a, 0.9), R * 1.06, 0.022, x, yb + h * 0.14, z, 24);
  }
  condensateur(b, M, s * 0.1, h * 0.34, 0, y + h * 0.16, 0, 20);
  o.toit(0, s * 0.16, s * 0.16, { x: s * 0.4, y: y + h * 0.16, z: s * 0.4, k: entre(s * 0.1, 0.3, 0.7) });
}

// Boîtier de mesure : une coque blanche fermée, façade à cadran et rangée de voyants (un par test).
function boitier(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.tests, 8, 2, 4, 10), h = haut(e, 1, 2.6, 0.075), y = socleBlanc(b, M, a, s);
  b.box(M.ceramic(a), s * 0.94, h, s * 0.94, 0, y, 0, 0, 0.12);
  for (const sg of [1, -1]) {
    b.slab(M.deep(), 0.05, h * 0.5, s * 0.72, sg * s * 0.468, y + h * 0.3, 0);
    for (let i = 0; i < n; i++) b.slab(M.light(i % 3 ? a : DORE, 0.9), 0.07, h * (0.12 + 0.24 * r()), (s * 0.4) / n, sg * s * 0.47, y + h * 0.36, s * 0.64 * ((i + 0.5) / n - 0.5));
  }
  grille(b, M, s * 0.36, s * 0.6, -s * 0.22, y + h, 0, 7);
  b.box(M.dark(), s * 0.34, h * 0.1, s * 0.6, s * 0.22, y + h, 0, 0, 0.04);
  o.toit(0, s * 0.3, s * 0.56, { x: s * 0.22, y: y + h * 1.1, k: entre(s * 0.12, 0.3, 0.8) });
}

// Bobines : des tores bobinés posés à plat, un par paquet de tests.
function bobines(b, M, e, s, r) {
  const a = couleur(e), n = nombre(e.features.tests, 8, 3, 1, 4), h = haut(e, 0.6, 1.5, 0.045), y = socleBlanc(b, M, a, s), c = n === 1 ? 1 : 2, R = (s * 0.42) / c;
  b.box(M.gunmetal(), s * 0.96, h * 0.2, s * 0.96, 0, y, 0, 0, 0.04);
  for (let i = 0; i < c * c; i++) {
    const x = (i % c - (c - 1) / 2) * s * 0.47, z = (Math.floor(i / c) - (c - 1) / 2) * s * 0.47, yb = y + h * 0.2;
    if (i >= n) { b.box(M.dark(), R * 1.5, h * 0.4, R * 1.5, x, yb, z, 0, 0.05); grille(b, M, R, R, x, yb + h * 0.4, z, 4); continue; }
    const ep = R * 0.27;
    b.add(M.deep(), new THREE.TorusGeometry(R * 0.68, ep, 10, 36), x, yb + ep, z, Math.PI / 2, 0, 0);
    for (let q = 0; q < 14; q++) {
      const t = (TAU * q) / 14;
      b.add(M.light(DORE, 0.22), new THREE.TorusGeometry(ep * 1.06, R * 0.045, 5, 12), x + Math.cos(t) * R * 0.68, yb + ep, z - Math.sin(t) * R * 0.68, 0, t + Math.PI / 2, 0);
    }
    b.cyl(M.ceramic(a), R * 0.3, R * 0.34, ep * 2.1, x, yb, z, 20);
    b.cyl(M.light(a, 1), R * 0.14, R * 0.14, 0.04, x, yb + ep * 2.1, z, 16);
  }
}

// Condensateurs : une grappe serrée de cylindres en aluminium brossé, un par clé étrangère au-delà de trois.
function condensateurs(b, M, e, s, r, o) {
  const a = couleur(e), n = entre(3 + (e.features.foreignKeys || 0), 5, 7), h = haut(e, 1.3, 3.2, 0.09), y = socleBlanc(b, M, a, s), R = s * 0.155;
  b.cyl(M.gunmetal(), s * 0.5, s * 0.5, h * 0.08, 0, y, 0, 36);
  b.ring(M.light(a, 1), s * 0.485, 0.035, 0, y + h * 0.08, 0, 48);
  condensateur(b, M, R, h * (0.9 + 0.2 * remplissage(e)), 0, y + h * 0.08, 0);
  for (let i = 0; i < n - 1; i++) {
    const t = (TAU * i) / (n - 1) + 0.3;
    condensateur(b, M, R * 0.9, h * (0.6 + 0.25 * r()), Math.cos(t) * s * 0.325, y + h * 0.08, -Math.sin(t) * s * 0.325);
  }
  o.contacts(y);
}

// Disques : des plateaux polis empilés dans un châssis ouvert ; le nombre suit les lignes de la table.
function disques(b, M, e, s, r, o) {
  const a = couleur(e), n = 2 + Math.round(remplissage(e) * 4), h = haut(e, 0.9, 2.2, 0.06), y = socleBlanc(b, M, a, s);
  for (let i = 0; i < n; i++) {
    const yi = y + (h * i) / n;
    b.cyl(M.dark(), s * 0.43, s * 0.43, (h / n) * 0.3, 0, yi, 0, 40);
    b.cyl(M.chrome(), s * 0.46, s * 0.46, (h / n) * 0.36, 0, yi + (h / n) * 0.3, 0, 48);
    b.ring(M.light(a, 0.8), s * 0.435, 0.025, 0, yi + (h / n) * 0.8, 0, 48);
  }
  b.cyl(M.ceramic(a), s * 0.17, s * 0.17, h * 1.08, 0, y, 0, 32);
  b.cyl(M.light(a, 0.9), s * 0.07, s * 0.07, 0.04, 0, y + h * 1.08, 0, 20);
  for (const x of [1, -1]) for (const z of [1, -1]) b.box(M.ceramic(a), s * 0.13, h * 1.04, s * 0.13, x * s * 0.44, y, z * s * 0.44, 0, 0.04);
  o.contacts(y);
}

// Panneau holographique : un cadre blanc incliné vers le ciel, où des lignes de lumière dessinent la page.
function holo(b, M, e, s, r) {
  const a = couleur(e), n = nombre(e.features.dom, 8, 3, 3, 7), h = haut(e, 1.2, 2.8, 0.075), y = socleBlanc(b, M, a, s), sens = M.sens || 1, pente = 0.5 * sens;
  b.box(M.gunmetal(), s * 0.5, h * 0.24, s * 0.86, -sens * s * 0.12, y, 0, 0, 0.06);
  for (const z of [1, -1]) b.box(M.ceramic(a), s * 0.16, h * 0.62, s * 0.1, -sens * s * 0.16, y, z * s * 0.4, 0, 0.04);
  const L = Math.min(h * 0.78, s * 0.8), yc = y + h * 0.24 + L * 0.44;
  // (u, v) : position sur le panneau, u le long de sa hauteur, v le long de la rue ; k : décollement.
  const pose = (mat, u, v, du, dv, k, ep) => {
    const x = -Math.sin(pente) * u + Math.cos(pente) * k * sens, yy = Math.cos(pente) * u + Math.abs(Math.sin(pente)) * k;
    b.add(mat, new THREE.BoxGeometry(ep, du, dv), x, yc + yy, v, 0, 0, pente);
  };
  pose(M.deep(), 0, 0, L, s * 0.82, 0, 0.05);
  for (const v of [1, -1]) pose(M.ceramic(a), 0, v * s * 0.42, L * 1.04, s * 0.04, 0, 0.12);
  for (const u of [1, -1]) pose(M.ceramic(a), u * L * 0.5, 0, L * 0.05, s * 0.86, 0, 0.12);
  pose(M.light(BLEU, 0.8), L * 0.38, 0, L * 0.06, s * 0.72, 0.04, 0.03);
  for (let i = 0; i < n; i++) {
    const w = s * (0.18 + 0.3 * r());
    pose(M.light(i % 4 === 2 ? DORE : BLEU, 0.55), L * (0.26 - (0.64 * (i + 0.5)) / n), -s * 0.36 + w / 2, (L * 0.24) / n, w, 0.04, 0.03);
  }
  pose(M.light(BLEU, 0.35), -L * 0.08, s * 0.22, L * 0.44, s * 0.24, 0.04, 0.03);
}

// Puces : un semis régulier de circuits intégrés à pattes, un par paquet d'événements et de nœuds.
function puces(b, M, e, s, r) {
  const a = couleur(e), n = cellules(e) > 5 ? 3 : 2, h = haut(e, 0.4, 1.1, 0.035), y = socleBlanc(b, M, a, s), p = (s * 0.94) / n;
  const allumees = cellules(e);
  for (let i = 0; i < n * n; i++) {
    const x = p * ((i % n) - (n - 1) / 2), z = p * (Math.floor(i / n) - (n - 1) / 2), hi = h * (0.7 + 0.5 * r());
    b.box(i % 2 ? M.dark() : M.deep(), p * 0.62, hi, p * 0.78, x, y, z, 0, 0.05);
    for (const sg of [1, -1]) for (let q = 0; q < 4; q++) b.slab(M.metal(), p * 0.16, hi * 0.4, p * 0.09, x + sg * p * 0.38, y, z + p * 0.68 * ((q + 0.5) / 4 - 0.5));
    if (i < allumees) b.slab(M.light(a, 0.95), p * 0.26, 0.04, p * 0.26, x, y + hi, z);
  }
}

// Dôme : une verrière à facettes sur une couronne blanche, éclairée par le bas ; un pan par événement.
function dome(b, M, e, s, r, o) {
  const a = couleur(e), n = nombre(e.features.events, 8, 1, 8, 12), y = socleBlanc(b, M, a, s), h = s * 0.16, R = s * 0.38;
  b.lathe(M.ceramic(a), [[0, 0], [s * 0.52, 0], [s * 0.52, h * 0.6], [s * 0.46, h], [R * 0.9, h], [R * 0.9, h * 0.8], [0, h * 0.8]], 0, y, 0, 40);
  verriere(b, M, R, 0, y + h, 0, n, a, DORE);
  o.toit(0, s * 0.14, s * 0.14, { x: s * 0.42, y, z: s * 0.42, k: 0.4 });
}

// Verrière à facettes : panneaux de verre, nervures claires, lueur `hauteur` sur la part haute `part` et
// `bas` au pied, d'intensité `k`.
// Sert aussi au cœur de la ville (kit.js).
function verriere(b, M, R, x, y, z, pans, hauteur, bas, part = 0.72, k = 0.26) {
  const calotte = (rayon, de, a) => new THREE.SphereGeometry(rayon, pans, Math.max(1, Math.round((a - de) * 4)), 0, TAU, (de * Math.PI) / 2, ((a - de) * Math.PI) / 2).toNonIndexed();
  const facettes = (g) => { g.computeVertexNormals(); return g; };
  b.add(M.glass(), facettes(calotte(R, 0, 1)), x, y, z);
  b.add(M.light(hauteur, k), facettes(calotte(R * 0.9, 0, part)), x, y, z);
  b.add(M.light(bas, k), facettes(calotte(R * 0.9, part, 1)), x, y, z);
  const p = R * 0.022, noeud = (i, k) => {
    const t = (TAU * i) / pans, v = (k * Math.PI) / 8;
    return new THREE.Vector3(-Math.cos(t) * Math.sin(v) * R, Math.cos(v) * R, Math.sin(t) * Math.sin(v) * R);
  };
  const barre = (u, v) => {
    const g = new THREE.CylinderGeometry(p, p, u.distanceTo(v), 5), m = u.clone().add(v).multiplyScalar(0.5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().sub(u).normalize()));
    b.add(M.metal(), g, x + m.x, y + m.y, z + m.z);
  };
  for (let i = 0; i < pans; i++) for (let k = 1; k <= 4; k++) {
    barre(noeud(i, k - 1), noeud(i, k));
    if (k < 4) barre(noeud(i, k), noeud(i + 1, k));
  }
  b.ring(M.light(bas, 0.8), R * 1.01, p * 1.3, x, y + p, z, 48);
}

// Réglettes : des rangées de diodes alignées sur des profilés, une par paquet de lignes de style.
function reglettes(b, M, e, s, r) {
  const a = couleur(e), n = entre(3 + Math.round(e.lines / 120), 3, 7), h = haut(e, 0.5, 1.3, 0.04), y = socleBlanc(b, M, a, s), teintes = [a, BLEU, DORE];
  for (let i = 0; i < n; i++) {
    const z = s * 0.94 * ((i + 0.5) / n - 0.5), w = (s * 0.94) / n, hi = h * (0.6 + (0.4 * i) / n), t = teintes[Math.floor(r() * 3)];
    b.box(M.ceramic(a), s * 0.94, hi, w * 0.72, 0, y, z, 0, 0.04);
    b.slab(M.deep(), s * 0.88, 0.02, w * 0.4, 0, y + hi, z);
    for (let q = 0; q < 8; q++) b.slab(M.light(t, 0.7), s * 0.07, 0.05, w * 0.26, s * 0.86 * ((q + 0.5) / 8 - 0.5), y + hi, z);
  }
}

// Les repères structurels priment sur le tirage et les modèles 3D. Le même seuil
// pilote le dessin et l'explication au survol de la légende.
export const REPERES = {
  class: ['methods', 12, processeur, texte('Capped processor · methods', 'Processeur à capot · méthodes')],
  table: ['foreignKeys', 2, condensateurs, texte('Capacitor cluster · foreign keys', 'Grappe de condensateurs · clés étrangères')],
  component: ['events', 6, bancBleu, texte('Blue memory bank · events', 'Banc de mémoire bleu · événements')],
  routes: ['routes', 8, hub, texte('Connector hub · routes', 'Carrefour de connecteurs · routes')],
  test: ['tests', 20, tubes, texte('Amber tubes · tests', 'Tubes ambrés · tests')],
  functions: ['functions', 10, radiateur, texte('Finned heatsink · functions', 'Radiateur à ailettes · fonctions')],
};

// Un bâtiment regroupé (regroupement.js) porte la SOMME des traits de ses fichiers : le seuil se juge
// donc sur la moyenne par fichier. Sur la somme, 58 des 92 groupes de classes de kanboard étaient des
// flèches, contre 50 classes sur 632 prises une à une (23/12/2026) : le repère ne repérait plus rien.
function repere(e) {
  const regle = REPERES[e.kind];
  return regle && e.features?.[regle[0]] / (e.membres?.length || 1) >= regle[1] ? regle[2] : null;
}

// Platine des modules enfichables, avec quatre vis fendues en retrait.
function platine(b, M, a, s) {
  const y = socleBlanc(b, M, a, s);
  for (const x of [-0.46 * s, 0.46 * s]) for (const z of [-0.46 * s, 0.46 * s]) {
    b.cyl(M.deep(), s * 0.038, s * 0.038, 0.018, x, y, z, 12);
    b.cyl(M.metal(), s * 0.026, s * 0.03, 0.018, x, y + 0.018, z, 12);
    b.slab(M.deep(), s * 0.04, 0.005, s * 0.008, x, y + 0.036, z, 0.7);
  }
  return y;
}

// Deux puces jumelles reliées par des pistes dorées sur un interposeur.
function jumelles(b, M, e, s, r, o) {
  const a = couleur(e), y = platine(b, M, a, s), h = haut(e, 0.4, 1.6, 0.045);
  const n = nombre(e.features.methods, 4, 1, 4, 11);
  for (let i = 0; i < n; i++) b.slab(M.light(DORE, 0.65), s * 0.3, 0.04, s * 0.025, 0, y, s * 0.7 * ((i + 0.5) / n - 0.5));
  for (const x of [-0.26 * s, 0.26 * s]) {
    b.box(M.gunmetal(), s * 0.42, h, s * 0.88, x, y, 0);
    for (let j = -3; j <= 3; j++) b.slab(M.light(DORE, 0.45), s * 0.018, h * 0.3, s * 0.9, x + j * s * 0.042, y + h * 0.12, 0);
    b.box(M.light(a, 0.7), s * 0.38, 0.04, s * 0.8, x, y + h, 0, 0, 0.015);
    b.box(M.metal(), s * 0.39, 0.1, s * 0.81, x, y + h + 0.04, 0, 0, 0.04);
    toitLong(o, 0, s * 0.34, s * 0.76, x, y + h + 0.14, s);
  }
}

// Caloducs parallèles entre deux peignes de refroidissement.
function caloducs(b, M, e, s, r, o) {
  const y = socleBlanc(b, M, couleur(e), s), h = haut(e, 0.55, 1.9, 0.055);
  const n = nombre(e.features.functions, 3, 2, 2, 5);
  for (const x of [-0.35 * s, 0.35 * s]) {
    b.box(M.gunmetal(), s * 0.28, h, s * 0.94, x, y, 0);
    for (let j = 0; j < 6; j++) b.slab(M.metal(), s * 0.3, h * 0.075, s * 0.96, x, y + h * (0.1 + j * 0.14), 0);
    toitLong(o, 0, s * 0.25, s * 0.86, x, y + h, s);
  }
  for (let i = 0; i < n; i++) {
    const z = s * 0.8 * ((i + 0.5) / n - 0.5);
    couche(b, M.chrome(), s * 0.058, s * 0.48, 0, y + h * 0.7, z);
    for (const x of [-0.16 * s, 0.16 * s]) couche(b, M.light(DORE, 0.75), s * 0.065, s * 0.045, x, y + h * 0.7, z);
  }
}

// Répartiteur à prises rectangulaires en façade.
function repartiteur(b, M, e, s) {
  const a = couleur(e), y = platine(b, M, a, s), h = haut(e, 0.55, 1.7, 0.045);
  const n = nombre(e.features.routes, 3, 1, 2, 7), p = s * 0.9 / n;
  b.box(M.ceramic(a), s, h, s * 0.72, 0, y, 0);
  grille(b, M, s * 0.68, s * 0.4, 0, y + h, 0);
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) {
    const x = p * (i - (n - 1) / 2);
    b.slab(M.gunmetal(), p * 0.9, h * 0.7, s * 0.15, x, y + h * 0.15, k * s * 0.4);
    b.slab(M.deep(), p * 0.72, h * 0.46, s * 0.02, x, y + h * 0.27, k * s * 0.475);
    b.slab(M.light(k > 0 ? BLEU : DORE, 1), p * 0.54, h * 0.07, s * 0.02, x, y + h * 0.34, k * s * 0.485);
  }
}

// Tiroirs de stockage à poignée et voyant individuel.
function tiroirs(b, M, e, s) {
  const a = couleur(e), y = socleBlanc(b, M, a, s), n = nombre(e.features.sql, 8, 3, 2, 6);
  const h = haut(e, 0.9, 2.8, 0.07), p = h / n;
  b.box(M.ceramic(a), s * 0.95, h + 0.14, s * 0.8, 0, y, 0);
  for (let i = 0; i < n; i++) {
    const t = y + 0.07 + p * i;
    b.slab(M.gunmetal(), s * 0.83, p * 0.9, s * 0.9, 0, t, 0);
    b.slab(M.metal(), s * 0.45, p * 0.25, s * 0.96, 0, t + p * 0.32, 0);
    b.slab(M.light(a, 1), s * 0.065, p * 0.2, s * 0.92, s * 0.33, t + p * 0.35, 0);
  }
  grille(b, M, s * 0.52, s * 0.42, 0, y + h + 0.14, 0);
}

// Banc de mesure à sondes verticales.
function sondes(b, M, e, s) {
  const y = platine(b, M, couleur(e), s), h = haut(e, 0.65, 2.2, 0.065);
  const n = nombre(e.features.tests, 8, 3, 3, 6);
  for (let i = 0; i < n; i++) {
    const t = TAU * i / n, x = s * 0.33 * Math.cos(t), z = s * 0.33 * Math.sin(t);
    b.cyl(M.gunmetal(), s * 0.105, s * 0.13, h * 0.45, x, y, z, 16);
    for (const k of [0.12, 0.24, 0.36]) b.cyl(M.metal(), s * 0.13, s * 0.13, h * 0.045, x, y + h * k, z, 16);
    b.cyl(M.metal(), s * 0.046, s * 0.068, h * 0.55, x, y + h * 0.45, z, 16);
    b.cyl(M.light(DORE, 1), s * 0.04, s * 0.052, h * 0.1, x, y + h, z, 16);
  }
  condensateur(b, M, s * 0.15, h * 0.68, 0, y, 0);
}

// Cartouches de données hexagonales, une cellule centrale entourée de satellites.
function alveoles(b, M, e, s, r, o) {
  const a = couleur(e), y = platine(b, M, a, s), h = haut(e, 0.6, 2, 0.06);
  const n = nombre(e.features.columns, 20, 4, 3, 6);
  for (let i = 0; i <= n; i++) {
    const t = TAU * i / n, x = i ? s * 0.34 * Math.cos(t) : 0, z = i ? s * 0.34 * Math.sin(t) : 0;
    const H = i ? h * 0.7 : h;
    b.cyl(M.gunmetal(), s * 0.155, s * 0.155, H, x, y, z, 6);
    b.cyl(M.light(a, 0.8), s * 0.145, s * 0.145, 0.04, x, y + H, z, 6);
    b.cyl(M.ceramic(a), s * 0.125, s * 0.155, 0.1, x, y + H + 0.04, z, 6);
    b.cyl(M.deep(), s * 0.09, s * 0.09, 0.025, x, y + H + 0.14, z, 6);
    b.cyl(M.light(i ? DORE : BLEU, 0.6), s * 0.045, s * 0.045, 0.03, x, y + H + 0.165, z, 6);
  }
  o.contacts(y);
}

// Objectif optique à bague crantée.
function objectif(b, M, e, s) {
  const a = couleur(e), y = platine(b, M, a, s), h = haut(e, 0.4, 1.5, 0.04);
  b.cyl(M.gunmetal(), s * 0.42, s * 0.47, h, 0, y, 0, 48);
  b.ring(M.metal(), s * 0.37, s * 0.05, 0, y + h, 0, 40);
  b.ring(M.light(BLEU, 1), s * 0.29, s * 0.015, 0, y + h, 0, 40);
  b.cyl(M.deep(), s * 0.17, s * 0.22, s * 0.09, 0, y + h, 0, 32);
  b.ring(M.light(BLEU, 0.5), s * 0.1, s * 0.012, 0, y + h + s * 0.09, 0, 32);
  b.sphere(M.glass(), s * 0.265, 0, y + h, 0, true);
  const n = nombre(e.features.dom, 12, 2, 6, 18);
  for (let i = 0; i < n; i++) {
    const t = TAU * i / n;
    b.slab(M.metal(), s * 0.06, h * 0.62, s * 0.08, s * 0.44 * Math.sin(t), y + h * 0.2, s * 0.44 * Math.cos(t), t);
  }
}

// Résonateur à quartz entre deux rangées de contacts.
function quartz(b, M, e, s) {
  const a = couleur(e), y = platine(b, M, a, s), h = haut(e, 0.6, 2, 0.05);
  const n = nombre(e.features.dom, 8, 2, 3, 8);
  b.box(M.metal(), s * 0.58, h, s * 0.93, 0, y, 0, 0, s * 0.14);
  b.box(M.deep(), s * 0.32, 0.06, s * 0.66, 0, y + h, 0, 0, 0.025);
  b.slab(M.light(BLEU, 0.8), s * 0.06, 0.02, s * 0.5, 0, y + h + 0.06, 0);
  for (const k of [-1, 1]) for (let i = 0; i < n; i++) {
    const z = s * 0.84 * ((i + 0.5) / n - 0.5);
    b.slab(M.metal(), s * 0.21, h * 0.18, s * 0.055, k * s * 0.37, y, z);
    b.slab(M.light(DORE, 0.5), s * 0.06, h * 0.19, s * 0.055, k * s * 0.45, y, z);
  }
}

// Matrice de guides lumineux dans une cassette graphite.
function guides(b, M, e, s) {
  const a = couleur(e), y = platine(b, M, a, s), h = haut(e, 0.5, 1.8, 0.05);
  const n = nombre(e.lines, 300, 75, 3, 8), p = s * 0.9 / n;
  for (let i = 0; i < n; i++) {
    const x = p * (i - (n - 1) / 2), H = h * (0.5 + 0.5 * i / (n - 1));
    b.box(M.gunmetal(), p * 0.86, H, s * 0.88, x, y, 0, 0, 0.03);
    b.slab(M.light(i % 3 ? BLEU : DORE, 0.85), p * 0.5, 0.04, s * 0.67, x, y + H, 0);
  }
}

// null : le bâtiment d'origine du genre (kit.js), qui garde sa part du tirage.
export const SILHOUETTES = {
  class: [null, gradins, barrettes, blocs, jumelles],
  functions: [null, atelier, turbine, ilot, caloducs],
  routes: [null, prises, portail, commutateur, repartiteur],
  model: [null, plateaux, coffre, capsules, tiroirs],
  test: [null, boitier, bobines, caissons, sondes],
  table: [null, batterie, disques, archives, alveoles],
  page: [null, ecran, cloitre, holo, objectif],
  component: [null, assemblage, dome, puces, quartz],
  style: [null, reglettes, nuancier, bassin, guides],
};

// Silhouette d'un élément, tirée de son identifiant ; null : bâtiment d'origine du genre.
export function choisirSilhouette(e) {
  const forme = repere(e);
  if (forme) return forme;
  const liste = SILHOUETTES[e.kind];
  if (!liste) return null;
  // Conserver les quatre cases historiques et la part du bâtiment d'origine (donc des GLB).
  const caseInitiale = Math.floor(seeded(e.id + ':silhouette')() * 4);
  return caseInitiale && seeded(e.id + ':carte')() < 0.25 ? liste[4] : liste[caseInitiale];
}

// Vrai si l'élément garde sa pièce 3D quand elle existe. Sinon il prend sa silhouette : trois bâtiments
// sur huit, tirés de l'identifiant (une moitié, moins ceux dont la silhouette est celle d'origine).
export function gardePiece(e) {
  if (repere(e)) return false;
  return !choisirSilhouette(e) || seeded(e.id + ':piece')() < 0.5;
}
