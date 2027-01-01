// Kit de bâtiments. Avec une pièce 3D (viewer/models), le bâtiment est la pièce posée sur un socle,
// étirée en hauteur selon la taille du fichier, avec ses annexes dans la cour et sur le toit ; sans
// pièce (paquet npm, ?modeles=0), il est assemblé à partir de primitives (primitives.js), selon une
// des quatre silhouettes de son genre (silhouettes.js, et le bâtiment d'origine ci-dessous).
// Tout ce qui varie vient de l'élément :
//   - l'emprise suit la taille du fichier ou de la table ; l'épaisseur du socle suit la complexité ;
//   - les annexes (annexes.js) disent ce que fait le code : SQL, réseau, routes, tests… ;
//   - le nombre de modules (aérations, panneaux, tuyaux, antennes) suit la complexité.
// Le tirage est déterministe (graine = identifiant) : un même code redonne toujours le même bâtiment.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ACCENT, niveauDe } from './materials.js';
import { profile, seconde } from './variants.js';
import { completer } from './layout.js';
import { Builder, seeded } from './primitives.js';
import { choisirSilhouette, gardePiece } from './silhouettes.js';
import { TYPES, annexesDe, developper, placeCour } from './annexes.js';

export { Builder, seeded } from './primitives.js';

const entre = (v, a, b) => Math.min(b, Math.max(a, v));

// Petits modules posés sur un toit rectangulaire (w × d, base à o.y, centré à o.x et o.z, échelle o.k) :
// leur nombre dit la complexité. Les annexes que le code réclame (M.toit, annexes.js) prennent d'abord une
// place, en ligne depuis le bord arrière du toit, tournées vers +x ; les modules aléatoires se partagent le
// reste. Celles qui ne tiennent pas restent dans la liste : buildElement les posera dans la cour.
function roofModules(b, M, r, n, w, d, o, accent) {
  // sens = −1 pour les rangées du fond, dont la face visible est du côté −x (voir buildElement).
  const sens = M.sens || 1, ox = o.x || 0, k0 = o.k ?? entre(w / 5, 0.4, 1.1);
  let x0 = -w / 2;
  while (M.toit && M.toit.length) {
    const a = M.toit[0], t = TYPES[a.type];
    const k = Math.min(k0 * (0.85 + 0.3 * r()), (w / 2 - x0 - 0.1) / t.w, (d * 0.8) / t.p);
    if (k < 0.3) break;
    // L'annexe n'est pas fondue dans la géométrie du bâtiment : elle se pose en instance comme les autres
    // (buildElement), dans le repère du bâtiment, d'où le décalage de l'origine du constructeur. Fondue,
    // elle ajoutait jusqu'à six matières par bâtiment : +638 appels de dessin par image sans les pièces
    // (démo, 17/12/2026).
    const dec = b.decalage || [0, 0, 0];
    M.poses.push({ type: a.type, coul: a.coul, x: dec[0] + ox + sens * (x0 + 0.04 + (t.w * k) / 2), y: dec[1] + o.y, z: dec[2] + (o.z || 0), ry: sens < 0 ? Math.PI : 0, k });
    x0 += t.w * k + 0.1;
    M.toit.shift();
  }
  const libre = w / 2 - x0;
  if (libre < 0.2) return;
  for (let i = 0; i < n; i++) {
    const kind = r();
    const sx = Math.min(w * (0.12 + r() * 0.22), libre * 0.9), sz = d * (0.12 + r() * 0.22);
    const x = ox + sens * ((x0 + w / 2) / 2 + (r() - 0.5) * (libre - sx) * 0.85), z = (o.z || 0) + (r() - 0.5) * (d - sz) * 0.85;
    if (kind < 0.4) { // caisson avec grille
      const h = 0.2 + r() * 0.5;
      b.box(M.ceramic(), sx, h, sz, x, o.y, z, 0, 0.05);
      b.slab(M.dark(), sx * 0.7, 0.03, sz * 0.7, x, o.y + h, z);
    } else if (kind < 0.65) { // aération ronde
      const rr = Math.min(sx, sz) * 0.4;
      b.cyl(M.ceramic(), rr, rr * 1.1, 0.25, x, o.y, z, 20);
      b.cyl(M.deep(), rr * 0.75, rr * 0.75, 0.03, x, o.y + 0.25, z, 20);
    } else if (kind < 0.85) { // tuyaux couchés
      const rr = 0.06 + r() * 0.06;
      // cyl() pose la base d'un cylindre debout : couché, son centre remonterait d'une demi-longueur.
      const yt = o.y + rr - sx * 0.7;
      b.cyl(M.metal(), rr, rr, sx * 1.4, x, yt, z, 10, 0, Math.PI / 2);
      b.cyl(M.metal(), rr, rr, sx * 1.4, x, yt, z + rr * 2.6, 10, 0, Math.PI / 2);
    } else { // balise lumineuse
      b.box(M.ceramic(), sx * 0.6, 0.35, sz * 0.6, x, o.y, z, 0, 0.04);
      b.slab(M.light(accent), sx * 0.5, 0.05, sz * 0.5, x, o.y + 0.35, z);
    }
  }
}

// ---- Bâtiments par genre -------------------------------------------------------------------------

// Classe : radiateur à ailettes (une ailette par méthode) dans un carter blanc, ou pile de cartes
// dressées façon cartes graphiques. La hauteur suit la taille du fichier, mais reste basse : c'est
// une carte-mère, pas une ville de gratte-ciel.
function bladeStack(b, M, e, s, r) {
  const a = ACCENT[e.kind] || '#ffffff', c = e.complexity, H = Math.min(4.6, 1.8 + Math.sqrt(e.lines) * 0.13);
  const k = 2 + Math.min(4, Math.round((e.features.methods || 4) / 5)), sw = s / k;
  b.box(M.gunmetal(), s * 1.1, 0.22, s * 1.1, 0, 0, 0, 0, 0.05);
  for (let j = 0; j < k; j++) {
    const z = -s / 2 + sw * (j + 0.5), hj = H * (0.82 + r() * 0.22), ep = sw * 0.62;
    b.box(M.ceramic(a), s * 0.96, hj, ep, 0, 0.22, z, 0, 0.05);
    b.box(M.gunmetal(), s * 0.8, hj * 0.78, ep * 1.06, 0, 0.22 + hj * 0.1, z, 0, 0.02);
    const fentes = Math.round(4 + c * 8);
    for (let i = 0; i < fentes; i++) b.slab(M.dark(), s * 0.7, 0.05, ep * 1.1, 0, 0.22 + hj * (0.14 + (0.7 * i) / fentes), z);
    // Chant avant : un peigne de contacts dorés, une lampe ambrée au-dessus ; un filet de la couleur du genre.
    b.slab(M.deep(), 0.05, hj * 0.62, ep * 0.7, s * 0.475, 0.22 + hj * 0.12, z);
    for (let q = 0; q < 10; q++) b.slab(M.light('#ffb75a', 0.3), 0.06, hj * 0.028, ep * 0.5, s * 0.485, 0.22 + hj * (0.16 + q * 0.055), z);
    b.slab(M.light('#ffb75a', 0.9), 0.06, hj * 0.08, ep * 0.4, s * 0.48, 0.22 + hj * 0.82, z);
    b.slab(M.light(a, 0.6), s * 0.8, 0.04, ep * 0.18, 0, 0.22 + hj, z);
    for (let q = 0; q < 3; q++) b.slab(M.chrome(), 0.12, 0.12, ep * 0.5, -s * 0.3 + q * s * 0.2, 0.22 + hj, z);
    // L'annexe de toit (pylône d'appels externes) se pose sur la première carte.
    if (j === 0) roofModules(b, M, r, 0, s * 0.96, ep, { y: 0.22 + hj, z }, a);
  }
}

function tower(b, M, e, s, r) {
  if (r() < 0.38) return bladeStack(b, M, e, s, r);
  const a = ACCENT[e.kind] || '#ffffff', c = e.complexity, H = Math.min(3.6, 1.2 + Math.sqrt(e.lines) * 0.1);
  const ailettes = Math.max(6, Math.min(18, e.features.methods || 8)), d = s * 0.86;
  // carter : socle, deux flasques blanches, dos fermé
  b.box(M.ceramic(a), s * 1.12, 0.3, s * 1.12, 0, 0, 0, 0, 0.08);
  b.box(M.gunmetal(), s, 0.25, d, 0, 0.3, 0, 0, 0.03);
  for (const sg of [1, -1]) b.box(M.ceramic(a), s * 1.04, H, 0.22, 0, 0.3, sg * (d / 2 + 0.11), 0, 0.07);
  b.box(M.ceramic(a), 0.24, H * 0.9, d, -s / 2 + 0.12, 0.3, 0, 0, 0.06);
  // ailettes de métal, hauteur en dents de scie quand la classe est complexe
  for (let i = 0; i < ailettes; i++) {
    const u = -d / 2 + (d * (i + 0.5)) / ailettes, hi = H * (0.86 - (c > 0.55 ? (i % 3) * 0.06 : 0));
    b.slab(M.metal(), s * 0.86, hi, (d / ailettes) * 0.42, s * 0.05, 0.55, u);
  }
  // tranche avant : bandeau lumineux et voyants
  b.slab(M.light(a, 0.9), 0.05, 0.12, d * 0.9, s * 0.5 + 0.02, 0.4, 0);
  b.slab(M.light(a, 0.7), s * 1.0, 0.05, 0.05, 0, 0.3 + H, d / 2 + 0.23);
  // capot : ventilateur pour les classes chargées
  if (c > 0.45) {
    const rr = Math.min(s, d) * 0.3;
    b.cyl(M.ceramic(a), rr * 1.15, rr * 1.15, 0.12, 0, 0.3 + H, 0, 32);
    b.cyl(M.deep(), rr, rr, 0.03, 0, 0.42 + H, 0, 32);
    b.ring(M.light(a, 0.8), rr * 1.02, 0.03, 0, 0.44 + H, 0, 32);
    for (let p = 0; p < 7; p++) { const tp = (p / 7) * Math.PI * 2; b.add(M.metal(), new THREE.BoxGeometry(rr * 0.8, 0.02, rr * 0.25), Math.cos(tp) * rr * 0.45, 0.47 + H, -Math.sin(tp) * rr * 0.45, 0.4, tp, 0); }
  }
  // Appels dehors : pylône en toiture (annexes.js), sur l'arrière des ailettes — au niveau des plus
  // basses quand elles sont en dents de scie, il ne flotte pas au-dessus des creux.
  if (M.toit && M.toit.length) roofModules(b, M, r, 0, s * 0.86, d * 0.9, { x: s * 0.05, y: 0.55 + H * (c > 0.55 ? 0.74 : 0.86) }, a);
  return H;
}

// Fonctions : baie de serveurs, une lame par paquet de fonctions, grille et filet lumineux en façade.
function rack(b, M, e, s, r) {
  const a = ACCENT[e.kind], c = e.complexity;
  const k = 2 + Math.min(5, Math.round((e.features.functions || 4) / 5)), sw = s / k, h = Math.min(3.4, 1.4 + Math.sqrt(e.lines) * 0.11);
  b.box(M.ceramic(a), s * 1.1, 0.3, s * 1.1, 0, 0, 0, 0, 0.1);
  let premier;
  for (let j = 0; j < k; j++) {
    const z = -s / 2 + sw * (j + 0.5), hj = h * (0.8 + r() * 0.3);
    b.box(M.ceramic(a), s, hj, sw * 0.86, 0, 0.3, z, 0, Math.min(0.18, sw * 0.12));
    b.box(M.deep(), 0.08, hj * 0.72, sw * 0.5, s / 2 + 0.01, 0.3 + hj * 0.12, z, 0, 0.02);
    const fentes = Math.round(3 + c * 9);
    for (let i = 0; i < fentes; i++) b.slab(M.dark(), 0.06, 0.04, sw * 0.46, s / 2 + 0.06, 0.3 + hj * (0.15 + (0.66 * i) / fentes), z);
    b.slab(M.light(a), 0.05, hj * 0.66, 0.05, s / 2 + 0.07, 0.3 + hj * 0.15, z + sw * 0.3);
    b.box(M.ceramic(a), s * 0.9, 0.18, sw * 0.66, 0, 0.3 + hj, z, 0, 0.05);
    if (j === 0) premier = { y: 0.48 + hj, z };
    if (r() < c) roofModules(b, M, r, 1, s * 0.8, sw * 0.6, { y: 0.48 + hj, z }, a);
  }
  // La cheminée d'un fichier peu complexe, restée sans lame, se pose sur la première.
  if (M.toit && M.toit.length) roofModules(b, M, r, 0, s * 0.8, sw * 0.6, premier, a);
}

// Accès aux données : composant de carte-mère, bloc plat cerné de broches (une par requête SQL).
function chip(b, M, e, s, r) {
  const a = ACCENT[e.kind], c = e.complexity, h = 0.8 + c * 1.6;
  b.box(M.ceramic(a), s, h, s, 0, 0, 0, 0, 0.18);
  b.box(M.gunmetal(), s * 0.7, 0.08, s * 0.7, 0, h, 0, 0, 0.03);
  b.slab(M.light(a), s * 0.5, 0.04, 0.05, 0, h + 0.05, 0);
  b.slab(M.light(a), 0.05, 0.04, s * 0.5, 0, h + 0.05, 0);
  const pins = Math.min(40, 4 + (e.features.sql || 0) * 2), parCote = Math.ceil(pins / 4);
  for (let i = 0; i < parCote; i++) {
    const t = -s / 2 + (s * (i + 0.5)) / parCote;
    for (const [x, z] of [[s / 2 + 0.12, t], [-s / 2 - 0.12, t], [t, s / 2 + 0.12], [t, -s / 2 - 0.12]]) b.slab(M.metal(), x === t ? 0.08 : 0.24, 0.1, x === t ? 0.24 : 0.08, x, 0.05, z);
  }
  roofModules(b, M, r, Math.round(c * 4), s * 0.9, s * 0.9, { y: h }, a);
}

// Test : turbine — carénage de révolution, pales inclinées, moyeu, anneau lumineux.
function turbine(b, M, e, s, r) {
  const a = ACCENT.test, R = s * 0.5, H = 1.3 + e.complexity * 1.6;
  b.cyl(M.dark(), R * 1.02, R * 1.06, 0.25, 0, 0, 0, 40);
  b.lathe(M.ceramic(a), [[R * 0.74, 0.25], [R * 0.96, 0.25], [R, 0.4], [R, H * 0.85], [R * 0.93, H], [R * 0.74, H], [R * 0.72, H * 0.9], [R * 0.74, 0.25]], 0, 0, 0, 56);
  b.cyl(M.deep(), R * 0.74, R * 0.74, 0.1, 0, H * 0.45, 0, 40);
  b.ring(M.light(a), R * 0.73, 0.05, 0, H * 0.58, 0);
  const pales = Math.max(8, Math.min(24, e.features.tests || 12));
  for (let i = 0; i < pales; i++) {
    const t = (i / pales) * Math.PI * 2;
    b.add(M.metal(), new THREE.BoxGeometry(R * 0.5, 0.05, R * 0.17), Math.cos(t) * R * 0.42, H * 0.72, -Math.sin(t) * R * 0.42, 0.45, t, 0);
  }
  b.cyl(M.metal(), R * 0.17, R * 0.2, H * 0.4, 0, H * 0.45, 0, 24);
  b.sphere(M.smooth(), R * 0.17, 0, H * 0.85, 0, true);
}

const tableLarge = e => e.kind === 'table' && e.features.columns >= 18;

// Clés étrangères d'une table : un contact métallique au bord de la carte, côté cote (+1 : face +x).
function contacts(b, M, e, s, cote = 1, y = 0.06) {
  const n = e.features.foreignKeys || 0;
  for (let k = 0; k < n; k++) b.slab(M.metal(), 0.2, 0.1, 0.14, (cote * s) / 2, y, s * ((k + 1) / (n + 1) - 0.5));
}

// Table : cuve de verre sur socle, colonne lumineuse dont la hauteur suit le nombre de lignes.
function tank(b, M, e, s, r) {
  const a = ACCENT.table, R = s * 0.4, H = 1.3 + (e.features.columns || 8) * 0.09;
  // Tables larges : quatre condensateurs. Les lignes modulent la hauteur
  // et les contacts en bord de carte matérialisent les clés étrangères.
  if (tableLarge(e)) {
    const rayon = s * 0.21, charge = Math.log10(1 + (e.features.rows || 0)) / 7;
    b.box(M.deep(), s, 0.22, s, 0, 0, 0);
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const x = i * s * 0.24, z = j * s * 0.24;
      const h = H * (0.65 + charge * 0.48 + i * 0.12);
      b.cyl(M.gunmetal(), rayon, rayon, h, x, 0.22, z);
      b.cyl(M.metal(), rayon * 0.94, rayon, 0.12, x, h + 0.22, z);
      b.ring(M.metal(), rayon, 0.045, x, h + 0.08, z);
      b.ring(M.light(a, 0.65), rayon, 0.04, x, 0.45, z);
      for (const t of [0, Math.PI / 2]) b.slab(M.dark(), rayon * 1.3, 0.014, 0.04, x, h + 0.34, z, t);
    }
    contacts(b, M, e, s, M.sens || 1);
    return;
  }
  b.lathe(M.ceramic(a), [[0, 0], [R * 1.28, 0], [R * 1.28, 0.3], [R * 1.12, 0.45], [R * 1.06, 0.62], [0, 0.62]], 0, 0, 0, 40);
  b.cyl(M.glass(), R, R, H, 0, 0.62, 0, 36);
  const plein = Math.max(0.12, Math.min(0.96, Math.log10((e.features.rows || 10) + 1) / 7));
  b.cyl(M.light(a, 0.9), R * 0.2, R * 0.2, H * plein, 0, 0.62, 0, 16);
  b.cyl(M.metal(), R * 0.08, R * 0.08, H, 0, 0.62, 0, 8);
  for (let i = 1; i < 4; i++) b.ring(M.metal(), R * 0.42, 0.035, 0, 0.62 + (H * i) / 4, 0, 32);
  for (let i = 0; i < 4; i++) { const t = Math.PI / 4 + (i * Math.PI) / 2; b.box(M.ceramic(a), 0.16, H, 0.16, Math.cos(t) * R * 1.02, 0.62, -Math.sin(t) * R * 1.02, -t, 0.05); }
  b.lathe(M.ceramic(a), [[0, 0], [R * 1.1, 0], [R * 1.1, 0.25], [R * 0.86, 0.45], [R * 0.5, 0.52], [0, 0.52]], 0, 0.62 + H, 0, 40);
  for (let i = 0; i < (e.features.foreignKeys || 0); i++) b.box(M.dark(), 0.22, 0.22, 0.22, (r() - 0.5) * R, 0.62 + H + 0.45, (r() - 0.5) * R, 0, 0.04);
}

// Routes / API : station à dôme de verre, orbe lumineux, antenne d'émission.
function domeStation(b, M, e, s, r) {
  const a = ACCENT.routes, R = s * 0.5;
  b.lathe(M.ceramic(a), [[0, 0], [R, 0], [R, 0.4], [R * 0.9, 0.55], [R * 0.9, 0.95], [R * 0.78, 1.05], [0, 1.05]], 0, 0, 0, 56);
  b.ring(M.light(a), R * 0.9, 0.05, 0, 0.72, 0);
  b.ring(M.ceramic(a), R * 0.72, 0.09, 0, 1.05, 0);
  b.cyl(M.metal(), R * 0.08, R * 0.12, R * 0.3, 0, 1.05, 0, 12);
  b.sphere(M.light(a, 1.2), R * 0.16, 0, 1.05 + R * 0.38, 0);
  b.sphere(M.glass(), R * 0.7, 0, 1.05, 0, true);
  b.cyl(M.metal(), 0.04, 0.05, R * 1.2, 0, 1.05 + R * 0.7, 0, 8);
  b.sphere(M.light(a, 1.5), 0.09, 0, 1.05 + R * 1.9, 0);
  const n = Math.min(12, e.features.routes || 3);
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; b.box(M.ceramic(a), 0.32, 0.5, 0.32, Math.cos(t) * R * 1.12, 0, -Math.sin(t) * R * 1.12, -t, 0.06); b.slab(M.light(a), 0.2, 0.04, 0.2, Math.cos(t) * R * 1.12, 0.5, -Math.sin(t) * R * 1.12); }
}

// Composant JS : banc de mémoire, rangées de cellules rétroéclairées dans un châssis de métal sombre
// (une cellule par paquet d'évènements ou d'appels), carter blanc sur deux côtés.
function ramBank(b, M, e, s, r) {
  const a = ACCENT[e.kind], c = e.complexity, h = 0.55 + c * 0.9, d = s * 0.8;
  b.box(M.ceramic(a), s * 1.08, 0.2, d * 1.1, 0, 0, 0, 0, 0.06);
  b.box(M.gunmetal(), s, h, d, 0, 0.2, 0, 0, 0.04);
  const cols = 3 + Math.round(c * 3), rows = 2 + Math.round(c * 2), cw = (s * 0.84) / cols, cd = (d * 0.8) / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = -s * 0.42 + cw * (i + 0.5), z = -d * 0.4 + cd * (j + 0.5), hc = 0.28 + r() * 0.25 * (0.5 + c);
    b.box(M.deep(), cw * 0.8, hc, cd * 0.78, x, 0.2 + h, z, 0, 0.02);
    b.slab(M.light(a, r() < 0.75 ? 0.5 : 0.18), cw * 0.66, 0.04, cd * 0.62, x, 0.2 + h + hc, z);
  }
  for (const sg of [1, -1]) b.box(M.ceramic(a), s * 1.04, h + 0.35, 0.16, 0, 0.2, sg * (d / 2 + 0.08), 0, 0.05);
  b.slab(M.light(a, 0.6), 0.04, 0.08, d * 0.8, s / 2 + 0.01, 0.2 + h * 0.5, 0);
}

// Page : grosse puce à capot. Boîtier blanc, capot de métal gravé d'un emblème lumineux, peigne de
// broches sur les côtés (une par composant ou requête de la page).
function lidChip(b, M, e, s, r) {
  const a = ACCENT[e.kind], c = e.complexity, w = s, d = s * 0.86, h = 0.7 + c * 1.1;
  b.box(M.gunmetal(), w * 1.12, 0.16, d * 1.12, 0, 0, 0, 0, 0.04);
  b.box(M.ceramic(a), w, h, d, 0, 0.16, 0, 0, 0.12);
  b.box(M.gunmetal(), w * 0.8, 0.12, d * 0.78, 0, 0.16 + h, 0, 0, 0.04);
  const top = 0.28 + h;
  b.ring(M.light(a, 0.9), Math.min(w, d) * 0.16, 0.025, 0, top + 0.01, 0, 6);
  b.ring(M.light(a, 0.6), Math.min(w, d) * 0.07, 0.02, 0, top + 0.01, 0, 6);
  for (const sg of [1, -1]) b.slab(M.deep(), w * 0.6, 0.02, 0.04, 0, top, sg * d * 0.3);
  const peigne = Math.min(16, 5 + Math.round(c * 10));
  for (let i = 0; i < peigne; i++) {
    const u = -w * 0.42 + (w * 0.84 * (i + 0.5)) / peigne;
    for (const sg of [1, -1]) b.slab(M.chrome(), 0.08, h * 0.45, 0.14, u, 0.18, sg * (d / 2 + 0.07));
  }
  b.slab(M.light(a, 0.8), 0.04, 0.1, d * 0.7, w / 2 + 0.01, 0.16 + h * 0.3, 0);
  // Requêtes réseau : paraboles en toiture (annexes.js), sur la partie arrière du capot, hors de l'emblème.
  roofModules(b, M, r, 0, w * 0.24, d * 0.6, { x: -w * 0.26, y: top, k: entre(w / 4, 0.4, 1.1) }, a);
}

// Style / gabarit : plaque basse à verrière, la plus lisse de la carte.
function pavilion(b, M, e, s, r) {
  if (e.kind === 'component') return ramBank(b, M, e, s, r);
  if (e.kind === 'page') return lidChip(b, M, e, s, r);
  const a = ACCENT[e.kind], c = e.complexity, w = s, d = s * 0.82, h = 0.6 + c * 1.0;
  b.box(M.ceramic(a), w * 1.06, 0.18, d * 1.06, 0, 0, 0, 0, 0.06);
  b.box(M.ceramic(a), w, h, d, 0, 0.18, 0, 0, Math.min(0.16, w * 0.05));
  b.box(M.deep(), w * 0.93, 0.12, d * 0.93, 0, 0.18 + h, 0, 0, 0.03);
  b.slab(M.light(a, 0.8), w * 0.7, 0.05, 0.03, 0, 0.18 + h + 0.04, d * 0.465 + 0.01);
  b.box(M.glass(), w * 0.62, 0.2, d * 0.52, 0, 0.3 + h, 0, 0, 0.05);
  roofModules(b, M, r, Math.round(c * 4), w * 0.8, d * 0.3, { y: 0.3 + h }, a);
}

// Interface : rotonde centrale à anneaux concentriques, gorges lumineuses, cœur incandescent.
// Substrat : composants de carte-mère posés dans les vides des plaques (condensateurs, petites
// puces à broches, grilles, bouches rondes). Ils ne représentent aucun fichier : c'est le décor qui
// donne la densité de la carte, tiré au sort de façon stable (graine = quartier).
export function substrate(b, M, x, y, z, t, r, k = 1) {
  const kind = r(), s = (0.45 + r() * 0.55) * k;
  if (kind < 0.3) { // condensateurs chromés
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) { b.cyl(M.chrome(), s * 0.22, s * 0.22, s * (0.5 + r() * 0.5), x + (i - (n - 1) / 2) * s * 0.55 * Math.sin(t), y, z + (i - (n - 1) / 2) * s * 0.55 * Math.cos(t), 16); }
  } else if (kind < 0.55) { // petite puce à broches
    b.box(M.dark(), s, s * 0.22, s * 0.7, x, y, z, t, 0.03);
    for (let i = 0; i < 4; i++) { const u = -s * 0.36 + (s * 0.72 * i) / 3; for (const sg of [1, -1]) b.slab(M.metal(), 0.06, 0.05, 0.14, x + Math.cos(t) * u + Math.sin(t) * sg * s * 0.42, y, z - Math.sin(t) * u + Math.cos(t) * sg * s * 0.42, t); }
  } else if (kind < 0.68) { // caisson à grille
    const h = s * (0.2 + r() * 0.35);
    b.box(M.ceramic(), s * 1.2, h, s * 0.8, x, y, z, t, 0.04);
    b.slab(M.deep(), s * 0.8, 0.02, s * 0.5, x, y + h, z, t);
  } else if (kind < 0.8) { // barrette à cellules bleues
    b.box(M.gunmetal(), s * 1.3, s * 0.18, s * 0.5, x, y, z, t, 0.02);
    for (let i = 0; i < 4; i++) { const u = -s * 0.45 + (s * 0.9 * (i + 0.5)) / 4; b.slab(M.light('#4fb8ff', 0.5), s * 0.16, 0.04, s * 0.3, x + Math.cos(t) * u, y + s * 0.18, z - Math.sin(t) * u, t); }
  } else { // bouche ronde
    b.cyl(M.ceramic(), s * 0.42, s * 0.48, s * 0.18, x, y, z, 20);
    b.cyl(M.deep(), s * 0.3, s * 0.3, 0.02, x, y + s * 0.18, z, 20);
  }
}

// Le cœur grandit en hauteur avec son rayon, sous plafond. Jusqu'à R_DEMO (rayon du cœur de la démo
// et de tout petit projet), rien ne change ; au-delà, ses hauteurs suivent le rayon, au plus
// HAUTEUR_MAX fois (mesuré le 16/12/2026 : à 80 modules, R = 164, le cœur restait un disque de 340 de
// large pour 5 de haut). Les machines posées dessus (turbines, carters, tuyaux) gardent leur taille,
// comme l'épaisseur des lumières et les chanfreins.
// Contrepartie : dans la vue par défaut (caméra à 27°), le bord du cœur cache ce qui est derrière
// lui, sur 4,5 fois sa hauteur : 10 unités à 80 modules avant, 27 avec ce plafond (l'anneau front et
// la moitié de l'anneau server du fond). Plafond 4 : le cœur reste un disque à lèvre basse ; 9 (le
// rapport de la démo) : 40 unités cachées pour peu de gain. D'où 6.
const R_DEMO = 17.5, HAUTEUR_MAX = 6;

export function buildCore(M, e, R) {
  e = completer(e); // appels directs (hors disposition) : un élément incomplet reste constructible
  const b = new Builder(), r = seeded(e.id), a = ACCENT.entry, c = e.complexity;
  const H = Math.min(HAUTEUR_MAX, Math.max(1, R / R_DEMO)), sol = 0.8 * H; // sol = dessus du tambour
  const n = 3 + Math.round(c);
  const pts = [[0, sol]], anneaux = [];
  for (let k = 0; k < n; k++) {
    const ri = R * (0.24 + (0.74 * k) / n), ro = R * (0.24 + (0.74 * (k + 1)) / n) - R * 0.04;
    // Un cratère : le cristal est au creux, la deuxième couronne fait le rebord, les autres descendent.
    const hk = (k ? 5.2 - (k - 1) * (2.6 / Math.max(1, n - 2)) : 3.4) * H;
    pts.push([ri, sol], [ri, hk - 0.3], [ri + 0.2, hk], [ro - 0.08, hk], [ro, hk - 0.12], [ro, sol]);
    anneaux.push([ri, ro, hk, k]);
  }
  pts.push([R, sol], [R, sol - 0.3], [R * 1.02, sol - 0.38], [R * 1.05, sol - 0.38], [R * 1.05, 0], [0, 0]);
  b.lathe(M.gunmetal(), pts, 0, 0, 0, 160);
  // Tambour extérieur et fenêtres de service sous la couronne.
  b.ring(M.light('#009bff', 1.6), R * 0.99, 0.19, 0, 2.25 * H, 0, 160);
  for (let i = 0; i < 32; i++) {
    const t = i * Math.PI / 16, x = Math.cos(t), z = -Math.sin(t);
    b.box(M.dark(), 0.7 * H, 1.8 * H, R * 0.18, x * R, 0.28 * H, z * R, t, 0.08);
    b.slab(M.light('#ff922b', 1.3), 0.1 * H, 0.22 * H, R * 0.13, x * (R + 0.36), 0.65 * H, z * (R + 0.36), t);
  }
  // Gorges : lumière continue sur les anneaux pairs, pointillée sur les impairs.
  for (const [ri, , , k] of anneaux) {
    if (k % 2 === 0) b.ring(M.light(a, 1.0), ri - R * 0.02, 0.06, 0, sol + 0.1, 0, 160);
    else for (let i = 0; i < 36; i++) { const t = (i / 36) * Math.PI * 2; b.slab(M.light(a, 0.9), 0.12, 0.05, 0.4, Math.cos(t) * (ri - R * 0.02), sol + 0.05, -Math.sin(t) * (ri - R * 0.02), t); }
  }
  for (const [ri, ro, hk, k] of anneaux) {
    const rm = (ri + ro) / 2, L = ro - ri, per = 2 * Math.PI * rm;
    const style = (k + Math.floor(r() * 2)) % 4;
    const nSeg = Math.max(8, Math.round(per / (style === 0 ? 2.2 : style === 2 ? 3 : 1.6)));
    for (let i = 0; i < nSeg; i++) {
      const t = ((i + (k % 2) * 0.5) / nSeg) * Math.PI * 2, ct = Math.cos(t), st = -Math.sin(t);
      b.slab(M.deep(), L * 0.96, 0.03, 0.08, ct * rm, hk - 0.01, st * rm, t);
      const t2 = t + Math.PI / nSeg, c2 = Math.cos(t2), s2 = -Math.sin(t2);
      if (style === 0) { // cellules de verre éclairées de l'intérieur
        if (i % 3 !== 2) { b.box(M.deep(), L * 0.5, 0.06, 0.9, c2 * rm, hk, s2 * rm, t2, 0.02); b.slab(M.light(a, 0.6), L * 0.4, 0.04, 0.7, c2 * rm, hk + 0.05, s2 * rm, t2); b.box(M.glass(), L * 0.5, 0.35 * H, 0.9, c2 * rm, hk + 0.06, s2 * rm, t2, 0.06); }
      } else if (style === 1) { // grilles d'aération
        b.slab(M.deep(), L * 0.6, 0.02, 0.9, c2 * rm, hk, s2 * rm, t2);
        for (let q = 0; q < 4; q++) b.slab(M.dark(), L * 0.6, 0.06, 0.08, c2 * rm + Math.sin(t2) * (q - 1.5) * 0.2, hk, s2 * rm + Math.cos(t2) * (q - 1.5) * 0.2, t2);
      } else if (style === 2) { // machinerie : carters ronds et tuyaux
        if (r() < 0.7) { const rr = Math.min(L * 0.3, 0.55); b.cyl(M.ceramic(a, 2), rr, rr * 1.1, 0.35, c2 * rm, hk, s2 * rm, 18); b.cyl(M.deep(), rr * 0.7, rr * 0.7, 0.03, c2 * rm, hk + 0.35, s2 * rm, 18); }
        if (r() < 0.5) b.cyl(M.metal(), 0.07, 0.07, L * 0.8, c2 * rm, hk + 0.08, s2 * rm, 8, 0, Math.PI / 2);
      } else if (r() < 0.55) { // panneaux en relief à voyant
        const sz = Math.min(L * 0.6, 0.5 + r() * 0.6);
        b.box(M.ceramic(a, 3), sz, (0.18 + r() * 0.4) * H, sz * 0.7, c2 * rm, hk, s2 * rm, t2, 0.05);
      }
      // Paroi de la couronne : montants gris et fenêtres ambrées, une bleue de loin en loin.
      b.slab(M.dark(), 0.1, Math.max(0.2, hk - sol - 0.25), 0.22, ct * (ro + 0.02), sol, st * (ro + 0.02), t);
      if (i % 3) b.slab(M.light(i % 7 ? '#ff9a3c' : '#2b9dff', 0.8), 0.05, 0.42 * H, (per / nSeg) * 0.5, c2 * (ro + 0.02), hk - 0.85 * H, s2 * (ro + 0.02), t2);
    }
  }
  // Mini-turbines sur la couronne extérieure, à des angles irréguliers.
  const nt = 3 + Math.round(c * 2);
  for (let i = 0; i < nt; i++) {
    const t = (i / nt) * Math.PI * 2 + r() * 0.6, rr = R * 0.9, x = Math.cos(t) * rr, z = -Math.sin(t) * rr, Rt = 0.8;
    const hk = anneaux[anneaux.length - 1][2];
    b.lathe(M.ceramic(a, 2), [[Rt * 0.7, 0], [Rt, 0], [Rt, 0.5], [Rt * 0.9, 0.6], [Rt * 0.7, 0.6], [Rt * 0.7, 0]], x, hk, z, 24);
    for (let p = 0; p < 10; p++) { const tp = (p / 10) * Math.PI * 2; b.add(M.metal(), new THREE.BoxGeometry(Rt * 0.55, 0.03, Rt * 0.16), x + Math.cos(tp) * Rt * 0.35, hk + 0.4, z - Math.sin(tp) * Rt * 0.35, 0.45, tp, 0); }
    b.ring(M.light(a, 0.8), Rt * 0.7, 0.03, x, hk + 0.3, z, 24);
  }
  // Paroi extérieure : fentes groupées par trois.
  for (let i = 0; i < 60; i++) { if (i % 5 > 2) continue; const t = (i / 60) * Math.PI * 2; b.slab(M.light(a, 0.8), 0.05, 0.3, 0.45, Math.cos(t) * (R * 1.052), 0.06, -Math.sin(t) * (R * 1.052), t); }
  // Centre : une couronne blanche et son cristal, bleu en haut, ambré au pied.
  const haute = anneaux[0][2], Rd = R * 0.25, [bord, , rebord] = anneaux[1];
  b.ring(M.light('#2b9dff', 1.5), bord + 0.1, 0.17, 0, rebord + 0.05, 0, 120);
  b.lathe(M.gunmetal(), [[0, sol], [R * 0.25, sol], [R * 0.25, haute], [0, haute]], 0, 0, 0, 64);
  b.lathe(M.ceramic(a, 1), [[Rd * 0.94, haute], [R * 0.31, haute], [R * 0.31, haute + 0.45 * H], [R * 0.29, haute + 0.65 * H], [Rd * 0.94, haute + 0.65 * H]], 0, 0, 0, 72);
  b.ring(M.light('#2b9dff', 1.2), R * 0.312, 0.09, 0, haute + 0.2 * H, 0, 96);
  cristal(b, M, Rd * 1.08, haute + 0.55 * H, r);
  // Quatre ponts blancs descendent du rebord jusqu'au pied : deux rails et un canal bleu.
  for (let i = 0; i < 4; i++) {
    const t = Math.PI / 4 + (i * Math.PI) / 2, ct = Math.cos(t), st = -Math.sin(t), larg = R * 0.17;
    const x0 = bord + R * 0.05, y0 = rebord + 0.35 * H, x1 = R * 1.02, y1 = 2.6 * H, pente = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0);
    const travee = (mat, h, w, dz, dy) => b.add(mat, new RoundedBoxGeometry(L, h, w, 2, Math.min(0.1, h * 0.3)),
      ct * (x0 + x1) / 2 + Math.sin(t) * dz, (y0 + y1) / 2 + dy, st * (x0 + x1) / 2 + Math.cos(t) * dz, 0, t, pente);
    travee(M.ceramic(), 0.5 * H, larg, 0, 0);
    for (const sg of [1, -1]) travee(M.ceramic(), 0.45 * H, larg * 0.24, sg * larg * 0.4, 0.35 * H);
    travee(M.light('#3aa8ff', 1.3), 0.06, larg * 0.3, 0, 0.28 * H);
    // Culée au bord du cœur, ouverte d'une fente ambrée.
    b.box(M.ceramic(), R * 0.13, y1 + 0.3 * H, larg * 1.5, ct * R * 1.03, 0, st * R * 1.03, t, 0.12);
    b.slab(M.light('#ff922b', 1.1), 0.08, 0.3 * H, larg * 0.8, ct * R * 1.096, 1.0 * H, st * R * 1.096, t);
    b.slab(M.deep(), R * 0.07, 0.04, larg * 0.9, ct * R * 1.03, y1 + 0.3 * H, st * R * 1.03, t);
  }
  return b.build(e);
}

// Cristal du cœur : une enveloppe de verre à facettes, plus large à mi-hauteur, et dedans un noyau blanc
// d'où partent des filaments, bleus vers le haut, ambrés vers le bas. Le verre reste transparent : un
// volume lumineux plein ferait une boule unie, sans profondeur.
function cristal(b, M, R, y, r) {
  const pans = 9, profil = [[0.62, 0], [1, 0.42], [0.93, 0.86], [0.5, 1.2], [0, 1.34]];
  const noeud = (i, k, f = 1) => {
    const t = ((i + (k % 2) * 0.5) / pans) * Math.PI * 2, [rayon, h] = profil[k];
    return new THREE.Vector3(Math.cos(t) * rayon * R * f, h * R, Math.sin(t) * rayon * R * f);
  };
  const facettes = [], arete = (u, v, p, mat) => {
    const g = new THREE.CylinderGeometry(p, p, u.distanceTo(v), 5), m = u.clone().add(v).multiplyScalar(0.5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().sub(u).normalize()));
    b.add(mat, g, m.x, y + m.y, m.z);
  };
  const teinte = (h) => M.light(h > 0.95 ? '#3f8cff' : h > 0.6 ? '#8fbcff' : h > 0.3 ? '#ffd9a8' : '#ff9a3c', 1.1);
  const centre = new THREE.Vector3(0, R * 0.52, 0);
  for (let k = 0; k < profil.length; k++) for (let i = 0; i < pans; i++) {
    const u = noeud(i, k);
    if (k < profil.length - 1) {
      // Deux triangles par maille, décalés d'un demi-pan d'un étage à l'autre.
      const v = noeud(i + 1, k), w = noeud(k % 2 ? i + 1 : i, k + 1), z = noeud(k % 2 ? i : i - 1, k + 1);
      facettes.push(u, w, v, u, z, w);
      arete(u, v, R * 0.012, M.light('#bcd8ff', 0.5));
      arete(u, w, R * 0.012, M.light('#bcd8ff', 0.5));
      if (k < profil.length - 2) arete(u, z, R * 0.012, M.light('#bcd8ff', 0.5));
    }
    // Un filament brisé du noyau vers le sommet de la facette.
    if (k === profil.length - 1 && i) continue;
    const bout = noeud(i, k, 0.94), coude = centre.clone().lerp(bout, 0.5).add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(R * 0.28));
    arete(centre, coude, R * 0.018, teinte((centre.y / R + profil[k][1]) / 2));
    arete(coude, bout, R * 0.011, teinte(profil[k][1]));
  }
  const g = new THREE.BufferGeometry().setFromPoints(facettes);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(facettes.length * 2), 2));
  g.computeVertexNormals();
  b.add(M.glass(), g, 0, y, 0);
  b.add(M.light('#e6efff', 1.6), new THREE.IcosahedronGeometry(R * 0.15, 1), 0, y + centre.y, 0);
  // Flèche bleue au-dessus du noyau, foyer ambré au pied.
  b.add(M.light('#4f97ff', 1), new THREE.ConeGeometry(R * 0.16, R * 0.5, 6), 0, y + R * 0.92, 0);
  b.ring(M.light('#ffae5c', 1.3), R * 0.5, R * 0.035, 0, y + R * 0.05, 0, 48);
}

const PAR_GENRE = { class: tower, routes: domeStation, functions: rack, model: chip, test: turbine, table: tank, page: pavilion, component: pavilion, style: pavilion };

// ---- Pièce 3D : socle, hauteur, toit ----------------------------------------------------------------

// Socle du bâtiment : son épaisseur suit la complexité du fichier, de 0,12 (code simple) à 0,72 (code
// embrouillé). Liserés lumineux de la couleur du genre sur les deux flancs.
function socle(b, M, e, s) {
  const H = 0.12 + 0.6 * Math.pow(entre(e.complexity, 0, 1), 1.5);
  b.box(M.deep(), s, H, s, 0, 0, 0, 0, 0.06);
  const lis = M.light(ACCENT[e.kind] || '#ffffff');
  for (const sign of [-1, 1]) b.slab(lis, 0.05, 0.07, s * 0.65, (sign * s) / 2, H / 2 - 0.035, 0);
  liserePied(b, lis, s);
  return H;
}

// Liseré au pied, sur les quatre côtés : le genre se lit de loin, quelle que soit la face vue.
function liserePied(b, lis, s) {
  for (const sign of [-1, 1]) {
    b.slab(lis, 0.08, 0.05, s + 0.12, sign * (s / 2 + 0.06), 0, 0);
    b.slab(lis, s + 0.12, 0.05, 0.08, 0, 0, sign * (s / 2 + 0.06));
  }
}

// Étirement vertical d'une pièce 3D : un long fichier monte. ×0,75 jusqu'à 150 lignes, ×1 à 300,
// ×1,25 à 600, ×1,35 à partir de 790.
const etirement = (e) => entre(1 + 0.25 * Math.log2(Math.max(1, e.lines) / 300), 0.75, 1.35);

// Carte des hauteurs d'une pièce 3D, pour poser une annexe sur un toit bien horizontal. Les pièces sont
// normalisées (parts.js) : plus grande dimension horizontale = 1, base sur y = 0, centrée. La carte
// est une grille de 40 × 40 cases sur ce carré ; chaque case garde la hauteur la plus haute des faces
// qui la recouvrent et regardent vers le haut (à 70° de la verticale au plus). Une case sans face
// (creux, bord de la pièce) vaut TROU : aucune annexe ne s'y pose.
const CARTES = new WeakMap(), N_CARTE = 40, TROU = -1e6;
function carteDe(part) {
  let carte = CARTES.get(part);
  if (carte) return carte;
  const h = new Float32Array(N_CARTE * N_CARTE).fill(TROU), N = N_CARTE;
  for (const mesh of part) {
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
    const fin = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < fin; i += 3) {
      const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
      const x0 = pos.getX(ia), y0 = pos.getY(ia), z0 = pos.getZ(ia);
      const x1 = pos.getX(ib), y1 = pos.getY(ib), z1 = pos.getZ(ib);
      const x2 = pos.getX(ic), y2 = pos.getY(ic), z2 = pos.getZ(ic);
      const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0, wx = x2 - x0, wy = y2 - y0, wz = z2 - z0;
      let ny = uz * wx - ux * wz;
      const norme = Math.hypot(uy * wz - uz * wy, ny, ux * wy - uy * wx);
      // Un modèle tracé à l'envers (faces visibles côté intérieur) donne une normale vers le bas.
      if (nor && (nor.getY(ia) + nor.getY(ib) + nor.getY(ic)) * ny < 0) ny = -ny;
      if (ny < 0.35 * norme) continue;
      const A2 = ux * wz - uz * wx;
      if (Math.abs(A2) < 1e-12) continue;
      const j0 = Math.max(0, Math.floor((Math.min(x0, x1, x2) + 0.5) * N)), j1 = Math.min(N - 1, Math.floor((Math.max(x0, x1, x2) + 0.5) * N));
      const i0 = Math.max(0, Math.floor((Math.min(z0, z1, z2) + 0.5) * N)), i1 = Math.min(N - 1, Math.floor((Math.max(z0, z1, z2) + 0.5) * N));
      // Aires signées (×2) des trois sous-triangles formés avec le centre de la case : le point est dans
      // le triangle si les trois ont le signe de l'aire du triangle, et ce sont ses poids barycentriques.
      let poses = 0;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const px = (j + 0.5) / N - 0.5, pz = (i + 0.5) / N - 0.5;
        const d0 = ux * (pz - z0) - uz * (px - x0), d1 = (x2 - x1) * (pz - z1) - (z2 - z1) * (px - x1), d2 = (x0 - x2) * (pz - z2) - (z0 - z2) * (px - x2);
        if (A2 > 0 ? d0 < 0 || d1 < 0 || d2 < 0 : d0 > 0 || d1 > 0 || d2 > 0) continue;
        const y = (d0 * y2 + d1 * y0 + d2 * y1) / A2;
        if (y > h[i * N + j]) h[i * N + j] = y;
        poses++;
      }
      // Triangle plus fin qu'une case : aucun centre n'est tombé dedans. Sa hauteur va au centre de
      // gravité si la case est encore un trou (sinon un plat fait de triangles fins resterait vide).
      if (!poses) {
        const j = Math.floor(((x0 + x1 + x2) / 3 + 0.5) * N), i = Math.floor(((z0 + z1 + z2) / 3 + 0.5) * N);
        if (i >= 0 && i < N && j >= 0 && j < N && h[i * N + j] === TROU) h[i * N + j] = (y0 + y1 + y2) / 3;
      }
    }
  }
  const ordre = [...h.keys()].filter((c) => h[c] !== TROU).sort((a, b) => h[b] - h[a]);
  carte = { N, h, ordre, fenetres: new Map() };
  CARTES.set(part, carte);
  return carte;
}

// Cherche sur la carte un plat pour une annexe : un carré de demi-côté au moins rh (rayon de son
// emprise, en unités de la pièce) dont le relief dépasse tol, loin des annexes déjà posées (prises :
// { x, z, r }). Rend { x, y, z } en unités de la pièce (y = point bas du plat) ou null. Les candidats
// se prennent par hauteur décroissante depuis un rang tiré au sort : un toit à plusieurs niveaux reçoit
// son annexe en haut, sans tomber toujours au même coin.
function platSur(carte, rh, tol, r, prises) {
  const { N, h, ordre, fenetres } = carte, rho = Math.min(22, Math.ceil(rh * N) + 1);
  let fen = fenetres.get(rho);
  if (!fen) {
    // Min et max glissants d'une fenêtre de 2ρ + 1 cases : en ligne, puis en colonne. Une fenêtre qui
    // touche un trou ou le bord de la pièce est écartée d'office (min = TROU).
    const minL = new Float32Array(N * N), maxL = new Float32Array(N * N), min = new Float32Array(N * N), max = new Float32Array(N * N);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      let lo = Infinity, hi = -Infinity;
      for (let q = -rho; q <= rho; q++) { const jj = j + q; if (jj < 0 || jj >= N) { lo = TROU; break; } const v = h[i * N + jj]; if (v < lo) lo = v; if (v > hi) hi = v; }
      minL[i * N + j] = lo; maxL[i * N + j] = lo === TROU ? TROU : hi;
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      let lo = Infinity, hi = -Infinity;
      for (let q = -rho; q <= rho; q++) { const ii = i + q; if (ii < 0 || ii >= N) { lo = TROU; break; } const a = minL[ii * N + j], bv = maxL[ii * N + j]; if (a < lo) lo = a; if (bv > hi) hi = bv; }
      min[i * N + j] = lo; max[i * N + j] = lo === TROU ? TROU : hi;
    }
    fen = { min, max }; fenetres.set(rho, fen);
  }
  const n = ordre.length, depart = Math.floor(r() * 40);
  for (let q = 0; q < n; q++) {
    const c = ordre[(depart + q) % n], bas = fen.min[c];
    if (bas === TROU || fen.max[c] - bas > tol) continue;
    const x = ((c % N) + 0.5) / N - 0.5, z = (Math.floor(c / N) + 0.5) / N - 0.5;
    if (prises.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + rh + 0.02)) continue;
    return { x, y: bas, z };
  }
  return null;
}

// Bâtiment d'un élément sur une parcelle carrée de côté size, dans son propre repère : +x = face vers
// l'extérieur de l'anneau (vue de la caméra par défaut pour les rangées du devant), ±z = voisins.
// cote = −1 pour les rangées du fond, que la caméra voit par leur face −x : la cour et les voyants
// passent de ce côté.
// Avec une pièce 3D (viewer/models) : la pièce sur son socle, étirée en hauteur avec la taille du
// fichier. Sans pièce (paquet npm, ?modeles=0) : bâtiment procédural. Dans les deux cas, les annexes
// que le code réclame (annexes.js) se posent sur le toit et dans la cour ; posées, elles restent en
// attente dans groupe.userData.annexes pour la ville, qui les instancie (creerPoseur).
// Équipement de toit d'une pièce : cherche une surface plane assez grande, hors des emprises déjà
// prises (poses). Rend la pose dans le repère du bâtiment, ou null : l'annexe ira dans la cour.
function poseToit(carte, a, { P, cx, H, ky, cote }, rt, poses) {
  const t = TYPES[a.type], k = entre(P / 5, 0.4, 1.1) * (0.85 + 0.3 * rt()), rh = (Math.hypot(t.w, t.p) / 2) * (k / P);
  // L'annexe peut s'enfoncer d'un quart de sa hauteur : un toit légèrement bombé la reçoit quand même.
  const spot = platSur(carte, rh, (0.25 * t.h * k) / (P * ky), rt, poses);
  if (!spot) return null;
  poses.push({ x: spot.x, z: spot.z, r: rh });
  return { ...a, x: cx + spot.x * P, y: H + spot.y * P * ky, z: spot.z * P, ry: (cote < 0 ? Math.PI : 0) + (rt() - 0.5) * 1.2, k };
}

// Pièce 3D d'un élément. Un profil qui a une seconde pièce la montre une fois sur deux, tirée de
// l'identifiant ; tant qu'elle manque ou si elle est illisible, la première reste, puis celle du genre.
export function choisirPiece(parts, e) {
  const { key, base } = profile(e), autre = seconde(key);
  return (autre && seeded(e.id + ':variante')() < 0.5 && parts?.get(autre)) || parts?.get(key) || parts?.get(base);
}

// varier : une partie des bâtiments laisse sa pièce 3D pour une silhouette (gardePiece, silhouettes.js),
// pour qu'un quartier ne répète pas la même pièce. La ville le demande ; un appel direct garde la pièce.
export function buildElement(M, e, size, cote = 1, varier = false) {
  e = completer(e); // appels directs (hors disposition) : un élément incomplet reste constructible
  const b = new Builder(), r = seeded(e.id), ra = seeded(e.id + ':annexes');
  const part = varier && !gardePiece(e) ? undefined : choisirPiece(M.parts, e);
  // 7 au plus dans la cour, 4 au plus sur le toit.
  const demande = annexesDe(e);
  const cour = developper(demande.filter((a) => a.lieu === 'cour')).slice(0, 7);
  const toit = developper(demande.filter((a) => a.lieu === 'toit')).slice(0, 4);
  // Deux bâtiments n'ont pas de toit libre, tout leur équipement va en cour : le banc de mémoire d'un
  // composant sans pièce, et une page. Une page est une puce — à capot pour le bâtiment procédural,
  // sur son cadre pour la pièce 3D, où le cadre est au niveau du sol. La parabole se posait en plein
  // milieu de la puce, sur chaque page qui appelle le réseau, et une climatiseuse y allait aussi une
  // fois sur deux (vérification du 17/12/2026). Ça tient toujours : une page réclame 3 capteurs et 4
  // annexes de toit au plus, pour 7 places en cour.
  if ((!part && e.kind === 'component') || e.kind === 'page') {
    for (const a of toit) if (cour.length < 7) cour.push(a);
    toit.length = 0;
  }
  // Une cour : le bâtiment rétrécit de deux bandes. Une fois sur deux il se colle à l'arrière de la
  // parcelle et la cour s'étale devant (façade) ; sinon elle fait le tour (campus).
  const bande = entre(0.18 * size, 0.45, 1);
  let P = size, cx = 0, H = 0;
  const reserver = () => {
    P = Math.max(0.5, 1 - (2 * bande) / size) * size;
    cx = ra() >= 0.5 ? (cote * (P - size)) / 2 : 0;
  };
  const attentes = [], prises = [];
  const poserCour = (a) => {
    const p = placeCour({ s: size, cx, P, H, cote }, a, ra, prises);
    if (!p) return;
    attentes.push({ ...a, ...p });
    prises.push({ x: p.x, z: p.z, hx: p.hx, hz: p.hz });
  };
  if (part) {
    H = socle(b, M, e, size);
    const ky = etirement(e), carte = carteDe(part);
    let poses = [];
    for (let essai = 0; ; essai++) {
      // Premier essai : la cour n'est réservée qu'à ce qui la réclame. Si la pièce n'a pas reçu tout son
      // équipement de toit, on recommence en la réservant : il se posera au sol. Rien n'est gardé du
      // premier essai : ses poses étaient prises sur une pièce plus large (17/12/2026, une cheminée
      // posée deux fois sur la démo).
      if (essai > 0 || cour.length) reserver();
      poses = []; attentes.length = 0;
      const rt = seeded(e.id + ':toit'), tombees = [];
      for (const a of toit) {
        const p = poseToit(carte, a, { P, cx, H, ky, cote }, rt, poses);
        if (p) attentes.push(p); else tombees.push(a);
      }
      if (!tombees.length || essai > 0 || cour.length) {
        for (const a of tombees) if (cour.length < 7) cour.push(a);
        break;
      }
    }
    if (e.kind === 'table') {
      contacts(b, M, e, size, cote, H);
      const n = e.features.foreignKeys || 0;
      for (let k = 0; k < n; k++) prises.push({ x: (cote * size) / 2, z: size * ((k + 1) / (n + 1) - 0.5), hx: 0.1, hz: 0.07 });
    }
    for (const a of cour) poserCour(a);
    const group = b.build(e);
    for (const template of part) {
      // Pièce droite (ni miroir ni quart de tour), étirée en hauteur avec la taille du fichier.
      const mesh = template.clone();
      mesh.scale.set(P, P * ky, P);
      mesh.position.set(cx, H, 0);
      mesh.userData.owner = e;
      group.add(mesh);
    }
    if (attentes.length) group.userData.annexes = attentes;
    return group;
  }
  // Bâtiment procédural : sa coque prend la texture de son niveau de complexité ; ses toits (rack,
  // chip, pavilion, lidChip, tour de classe) reçoivent les annexes de toit. Celles qui n'ont pas trouvé
  // de toit descendent dans la cour.
  const niveau = niveauDe(e.complexity);
  const Me = { ...M, ceramic: (t) => M.ceramic(t, t ? niveau : 1), toit: [...toit], sens: cote, poses: [] };
  const dessiner = choisirSilhouette(e);
  let taille = size;
  if (cour.length) {
    reserver();
    H = socle(b, M, e, size);
    b.origine(cx, H, 0);
    // Le constructeur pose son propre socle, plus large que sa taille ; la station de routes déborde
    // encore plus (ses douze plots).
    taille = P / (e.kind === 'routes' && !dessiner ? 1.45 : 1.12);
  }
  if (dessiner) {
    const outils = {
      toit: (n, w, d, pose) => roofModules(b, Me, r, n, w, d, pose, ACCENT[e.kind] || '#ffffff'),
      contacts: (y) => contacts(b, Me, e, taille * 1.1, cote, y),
    };
    dessiner(b, Me, e, taille, r, outils);
  } else (PAR_GENRE[e.kind] || tower)(b, Me, e, taille, r);
  // Sans cour, pas de socle, donc pas de liseré : les fichiers de fonctions, le genre le plus fréquent,
  // passaient pour des blocs blancs en vue d'ensemble (01/01/2027). Leur embase fait 1,1 fois leur taille.
  if (e.kind === 'functions' && !H) liserePied(b, M.light(ACCENT.functions), taille * 1.1);
  // Ce que les toits du bâtiment ont reçu (roofModules), puis ce qui n'a pas tenu et descend dans la cour.
  for (const p of Me.poses) attentes.push(p);
  for (const a of Me.toit) if (cour.length < 7) cour.push(a);
  for (const a of cour) poserCour(a);
  const group = b.build(e);
  if (attentes.length) group.userData.annexes = attentes;
  return group;
}
