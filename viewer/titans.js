// Titans : le plus gros élément de chaque genre (elireTitans, layout.js) devient un composant
// d'ordinateur du futur, sur une parcelle agrandie. On retrouve ainsi d'un coup d'œil où le projet
// concentre ses classes, ses routes, ses tables… Concepts : planche DALL-E du 23/12/2026.
//
// Mêmes règles que les silhouettes (silhouettes.js) : la forme tient dans s × 1,12, repose sur y = 0,
// et le nombre de pièces répétées suit une mesure du code.
//
// Signature : (b, M, e, s, o) avec o = { toit, contacts, rotor }. `rotor(axe, vitesse, x, y, z)` rend un
// constructeur à part, dont les pièces tournent autour de ce point.
import * as THREE from 'three';
import { TAU, couche, couleur, entre, nombre, prisme } from './silhouettes.js';
import { texte } from './langue.js';

// Fondation à degrés, liseré continu, et un contrefort à chaque angle : leurs plateaux reçoivent les
// équipements de toit réclamés par le code (annexes). Rend la hauteur du plancher.
function fondation(b, M, e, s, o) {
  const a = couleur(e), h = s * 0.05, feu = M.light(a, 1.2);
  b.box(M.ceramic(a), s * 1.1, h, s * 1.1, 0, 0, 0, 0, s * 0.015);
  b.slab(feu, s * 1.03, h * 0.3, s * 1.03, 0, h, 0);
  b.box(M.gunmetal(), s * 1.02, h, s * 1.02, 0, h * 1.3, 0, 0, s * 0.012);
  const y = h * 2.3;
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const x = i * s * 0.45, z = j * s * 0.45;
    b.box(M.ceramic(a), s * 0.15, s * 0.1, s * 0.15, x, y, z, 0, s * 0.02);
    b.slab(M.deep(), s * 0.12, s * 0.008, s * 0.12, x, y + s * 0.1, z);
    if (M.toit?.length) o.toit(0, s * 0.14, s * 0.14, { x, y: y + s * 0.108, z, k: entre(s * 0.1, 0.4, 1.1) });
  }
  for (const sg of [-1, 1]) for (let i = -2; i <= 2; i++) {
    b.slab(M.metal(), s * 0.06, s * 0.02, s * 0.045, sg * s * 0.47, y, i * s * 0.09);
    b.slab(M.metal(), s * 0.045, s * 0.02, s * 0.06, i * s * 0.09, y, sg * s * 0.47);
  }
  return y;
}
const tore = (R, t, seg = 64, cotes = 8) => new THREE.TorusGeometry(R, t, cotes, seg);
// Profil (x, y) extrudé d'épaisseur ep, centré sur z = 0.
function lame(points, ep) {
  return new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: ep, bevelEnabled: false }).translate(0, 0, -ep / 2);
}

// Classe : processeur neuronal. Un étage de calcul par paquet de méthodes, tenu par quatre
// contreforts, puce en lévitation au sommet.
function neuronal(b, M, e, s, o) {
  const a = couleur(e), y = fondation(b, M, e, s, o), n = nombre(e.features.methods, 12, 3, 5, 12), H = s * 1.3, p = H / n;
  b.box(M.deep(), s * 0.42, H, s * 0.42, 0, y, 0, 0, s * 0.01);
  for (let i = 0; i < n; i++) {
    const w = s * (0.68 - (0.2 * i) / n), v = y + i * p;
    b.box(i % 3 === 2 ? M.gunmetal() : M.ceramic(a), w, p * 0.52, w, 0, v, 0, 0, s * 0.012);
    b.slab(M.light(a, 1.1), w * 0.9, p * 0.14, w * 0.9, 0, v + p * 0.52, 0);
    for (let q = -2; q <= 2; q++) for (const sg of [-1, 1]) {
      b.slab(M.dark(), s * 0.012, p * 0.3, w * 0.12, sg * w * 0.5, v + p * 0.12, q * w * 0.18);
      b.slab(M.dark(), w * 0.12, p * 0.3, s * 0.012, q * w * 0.18, v + p * 0.12, sg * w * 0.5);
    }
  }
  // Puits de lumière sur les faces ±x, encadré de deux pilastres : on voit battre le cœur de la classe.
  for (const sg of [-1, 1]) {
    b.slab(M.light(a, 1.5), s * 0.03, H * 0.96, s * 0.07, sg * s * 0.3, y, 0);
    b.slab(M.glass(), s * 0.07, H * 0.98, s * 0.13, sg * s * 0.31, y, 0);
    for (const u of [-1, 1]) b.box(M.ceramic(a), s * 0.16, H * 1.05, s * 0.07, sg * s * 0.29, y, u * s * 0.105, 0, s * 0.012);
  }
  const profil = [[0.5, 0], [0.5, 0.18], [0.36, 0.62], [0.33, 1.16], [0.22, 1.36], [0.22, 1.2], [0.28, 0.6], [0.34, 0]].map(([x, v]) => [x * s, v * s]);
  for (let i = 0; i < 4; i++) {
    const t = TAU / 8 + i * TAU / 4;
    b.add(M.ceramic(a), lame(profil, s * 0.13), 0, y, 0, 0, t);
    b.add(M.light(a, 1.5), lame(profil.map(([x, v]) => [x + s * 0.006, v]), s * 0.022), 0, y, 0, 0, t);
  }
  const c = y + H + s * 0.17;
  b.cyl(M.light(a, 1.6), s * 0.02, s * 0.07, s * 0.16, 0, y + H, 0, 12);
  const puce = o.rotor('y', 0.35, 0, c, 0);
  puce.box(M.gunmetal(), s * 0.3, s * 0.045, s * 0.3, 0, 0, 0, 0, s * 0.01);
  puce.box(M.chrome(), s * 0.2, s * 0.025, s * 0.2, 0, s * 0.045, 0, 0, s * 0.008);
  for (let i = -3; i <= 3; i++) for (const sg of [-1, 1]) {
    puce.slab(M.light(a, 1.5), s * 0.05, s * 0.012, s * 0.016, sg * s * 0.17, s * 0.015, i * s * 0.04);
    puce.slab(M.light(a, 1.5), s * 0.016, s * 0.012, s * 0.05, i * s * 0.04, s * 0.015, sg * s * 0.17);
  }
}

// Fonctions : carte graphique dressée, deux turbines géantes par face, une pale par paquet de fonctions.
function graphique(b, M, e, s, o) {
  const a = couleur(e), y = fondation(b, M, e, s, o), n = nombre(e.features.functions, 10, 2, 7, 13), H = s * 0.98, ep = s * 0.3, L = s * 1.02, v0 = y + s * 0.1;
  b.box(M.gunmetal(), ep * 1.3, s * 0.1, L * 0.7, 0, y, 0, 0, s * 0.02);
  for (let i = 0; i < 15; i++) for (const sg of [-1, 1]) b.slab(M.chrome(), s * 0.012, s * 0.075, s * 0.026, sg * ep * 0.66, y + s * 0.01, (i - 7) * s * 0.044);
  b.box(M.deep(), ep * 0.72, H, L, 0, v0, 0, 0, s * 0.03);
  for (let i = 0; i < 22; i++) b.slab(M.metal(), ep * 0.8, H * 0.93, s * 0.012, 0, v0 + H * 0.05, (i - 10.5) * L / 22.5);
  // Carénage : cadre massif, percé de deux ouvertures où tournent les turbines.
  for (const sg of [-1, 1]) {
    const x = sg * ep * 0.46, cadre = new THREE.Shape([[-0.5, 0], [0.42, 0], [0.5, 0.1], [0.5, 1], [-0.42, 1], [-0.5, 0.9]].map(([u, v]) => new THREE.Vector2(u * L, v * H)));
    const R = s * 0.225, yc = H * 0.5;
    for (const u of [-1, 1]) { const trou = new THREE.Path(); trou.absarc(u * L * 0.25, yc, R * 1.06, 0, TAU, true); cadre.holes.push(trou); }
    b.add(M.ceramic(a), new THREE.ExtrudeGeometry(cadre, { depth: s * 0.05, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -s * 0.025), x, v0, 0, 0, Math.PI / 2);
    for (const u of [-1, 1]) {
      const z = u * L * 0.25;
      b.add(M.light(a, 1.5), tore(R * 1.04, s * 0.011, 48), x + sg * s * 0.027, v0 + yc, z, 0, Math.PI / 2);
      const f = o.rotor('x', u * sg * 1.6, x, v0 + yc, z);
      couche(f, M.gunmetal(), R * 0.3, s * 0.05, 0, 0, 0, 'x', 24);
      couche(f, M.light(a, 1.3), R * 0.2, s * 0.056, 0, 0, 0, 'x', 24);
      for (let i = 0; i < n; i++) {
        const t = i * TAU / n;
        const pale = new THREE.BoxGeometry(s * 0.008, R * 0.7, R * 1.9 / n + R * 0.1).rotateY(0.6).translate(0, R * 0.62, 0).rotateX(t);
        f.add(M.metal(), pale);
      }
    }
    for (const v of [0.07, 0.93]) b.slab(M.light(a, 1.1), s * 0.012, s * 0.014, L * 0.7, x + sg * s * 0.026, v0 + H * v, 0);
  }
  // Caloducs en arceau au-dessus de la carte, et bandeau lumineux de crête.
  b.slab(M.light(a, 1.4), ep * 0.2, s * 0.03, L * 0.86, 0, v0 + H, 0);
  for (let i = 0; i < 5; i++) b.add(M.chrome(), new THREE.TorusGeometry(ep * 0.42, s * 0.02, 8, 20, Math.PI), 0, v0 + H - s * 0.01, (i - 2) * L * 0.17);
}

// Routes : routeur photonique. Un faisceau incliné par route monte du tambour à la grande couronne,
// autour d'une flèche de commutation.
function photonique(b, M, e, s, o) {
  const a = couleur(e), y = fondation(b, M, e, s, o), n = entre(e.features.routes || 8, 8, 24), feu = M.light(a, 1.5);
  b.lathe(M.ceramic(a), [[0, 0], [s * 0.5, 0], [s * 0.5, s * 0.06], [s * 0.38, s * 0.14], [0, s * 0.14]], 0, y, 0, 48);
  b.lathe(M.gunmetal(), [[0, 0], [s * 0.3, 0], [s * 0.33, s * 0.05], [s * 0.33, s * 0.13], [s * 0.26, s * 0.18], [0, s * 0.18]], 0, y + s * 0.14, 0, 48);
  b.ring(feu, s * 0.335, s * 0.012, 0, y + s * 0.23, 0, 48);
  const r0 = s * 0.3, y0 = y + s * 0.3, r1 = s * 0.5, y1 = y + s * 0.72, L = Math.hypot(r1 - r0, y1 - y0), pente = Math.atan2(y1 - y0, r1 - r0);
  for (let i = 0; i < n; i++) {
    const t = i * TAU / n, c = Math.cos(t), d = -Math.sin(t);
    const incline = (l, e1, e2) => new THREE.BoxGeometry(l, e1, e2).rotateZ(pente).translate((r0 + r1) / 2, (y0 + y1) / 2, 0).rotateY(t);
    b.add(feu, incline(L, s * 0.014, s * 0.014));
    b.add(M.metal(), incline(L * 0.3, s * 0.03, s * 0.03).translate(-c * (r1 - r0) * 0.38, -(y1 - y0) * 0.38, -d * (r1 - r0) * 0.38));
    b.box(M.ceramic(a), s * 0.05, s * 0.045, s * 0.045, c * r1, y1 - s * 0.02, d * r1, t, s * 0.008);
  }
  b.add(M.metal(), tore(r1, s * 0.017, 72), 0, y1, 0, Math.PI / 2);
  b.add(feu, tore(r1 - s * 0.016, s * 0.007, 72), 0, y1 + s * 0.012, 0, Math.PI / 2);
  // Flèche : quatre lames blanches serrées autour d'un cœur incandescent.
  b.cyl(feu, s * 0.05, s * 0.08, s * 0.95, 0, y + s * 0.3, 0, 12);
  const lamelle = [[0.3, 0.1], [0.36, 0.1], [0.2, 0.5], [0.13, 1.42], [0.1, 1.42], [0.09, 0.5]].map(([x, v]) => [x * s, v * s]);
  for (let i = 0; i < 4; i++) {
    b.add(M.ceramic(a), lame(lamelle, s * 0.075), 0, y, 0, 0, TAU / 8 + i * TAU / 4);
    b.add(M.gunmetal(), lame(lamelle.map(([x, v]) => [x * 0.92, v * 0.86]), s * 0.1), 0, y, 0, 0, TAU / 8 + i * TAU / 4);
  }
  const iris = o.rotor('y', 0.8, 0, y + s * 0.98, 0);
  iris.add(M.chrome(), tore(s * 0.25, s * 0.014, 56), 0, 0, 0, Math.PI / 2 + 0.22);
  iris.add(feu, tore(s * 0.234, s * 0.006, 56), 0, 0, 0, Math.PI / 2 + 0.22);
}

// Accès aux données : ordinateur quantique. Le lustre pend dans son portique, de moins en moins large
// jusqu'à la puce ; ses lignes de mesure se comptent en requêtes SQL.
function quantique(b, M, e, s, o) {
  const a = couleur(e), y = fondation(b, M, e, s, o), n = nombre(e.features.sql, 12, 2, 8, 18), H = s * 1.42, feu = M.light(a, 1.1);
  const jambe = [[0.5, 0], [0.66, 0], [0.62, 0.3], [0.52, 1.3], [0.42, 1.54], [0.3, 1.56], [0.3, 1.45], [0.4, 1.4], [0.45, 1.2], [0.53, 0.3]].map(([x, v]) => [x * s, v * s]);
  const filet = [[0.625, 0.3], [0.637, 0.3], [0.532, 1.3], [0.52, 1.3]].map(([x, v]) => [x * s, v * s]);
  for (let i = 0; i < 4; i++) {
    const t = TAU / 8 + i * TAU / 4;
    b.add(M.ceramic(a), lame(jambe, s * 0.12), 0, y, 0, 0, t);
    b.add(M.gunmetal(), lame([[0.55, 0.12], [0.62, 0.12], [0.5, 1.26], [0.455, 1.26]].map(([x, v]) => [x * s, v * s]), s * 0.13), 0, y, 0, 0, t);
    b.add(M.light(a, 1.3), lame(filet, s * 0.03), 0, y, 0, 0, t);
  }
  b.lathe(M.ceramic(a), [[0, 0], [s * 0.4, 0], [s * 0.44, s * 0.03], [s * 0.44, s * 0.08], [s * 0.36, s * 0.13], [0, s * 0.13]], 0, y + H, 0, 48);
  b.ring(M.light(a, 1.4), s * 0.445, s * 0.012, 0, y + H + s * 0.055, 0, 64);
  b.cyl(M.gunmetal(), s * 0.16, s * 0.2, s * 0.09, 0, y + H + s * 0.13, 0, 24);
  const etages = [[0.35, 1.3], [0.31, 1.07], [0.26, 0.85], [0.2, 0.64], [0.14, 0.45]];
  etages.forEach(([R, v], k) => {
    b.cyl(M.chrome(), R * s, R * s, s * 0.026, 0, y + v * s, 0, 48);
    b.ring(feu, R * s, s * 0.008, 0, y + v * s + s * 0.013, 0, 48);
    if (k === etages.length - 1) return;
    const [r2, v2] = etages[k + 1], h = (v - v2) * s;
    for (let i = 0; i < n; i++) {
      const t = (i + k * 0.5) * TAU / n, R1 = r2 * s * 0.88;
      b.cyl(i % 3 ? M.metal() : feu, s * 0.007, s * 0.007, h, Math.cos(t) * R1, y + v2 * s, Math.sin(t) * R1, 6);
    }
    b.cyl(M.metal(), s * 0.04, s * 0.04, h, 0, y + v2 * s, 0, 12);
    // Boucles d'atténuation, sous le bord de chaque plateau.
    for (let i = 0; i < 8; i++) { const t = i * TAU / 8; b.add(M.chrome(), tore(s * 0.028, s * 0.006, 16, 6), Math.cos(t) * R * s * 0.92, y + v * s - s * 0.026, -Math.sin(t) * R * s * 0.92, 0, t); }
  });
  prisme(b, M.gunmetal(), s * 0.09, s * 0.16, 0, y + s * 0.29, 0, 6);
  b.cyl(M.light(a, 1.8), s * 0.06, s * 0.03, s * 0.05, 0, y + s * 0.24, 0, 6);
  b.lathe(M.gunmetal(), [[0, 0], [s * 0.3, 0], [s * 0.26, s * 0.05], [0, s * 0.05]], 0, y, 0, 32);
  for (const R of [0.1, 0.17, 0.24]) b.ring(feu, R * s, s * 0.008, 0, y + s * 0.052, 0, 48);
}

// Tests : banc d'étalonnage. Trois anneaux gyroscopiques tournent autour d'un étalon ; une graduation par test.
function etalonnage(b, M, e, s, o) {
  const a = couleur(e), y = fondation(b, M, e, s, o), n = entre(e.features.tests || 20, 12, 48), yc = y + s * 0.6, feu = M.light(a, 1);
  b.lathe(M.gunmetal(), [[0, 0], [s * 0.5, 0], [s * 0.46, s * 0.06], [s * 0.2, s * 0.1], [s * 0.08, s * 0.2], [0, s * 0.2]], 0, y, 0, 48);
  for (let i = 0; i < n; i++) { const t = i * TAU / n; b.slab(feu, s * (i % 4 ? 0.03 : 0.06), s * 0.012, s * 0.01, Math.cos(t) * s * 0.42, y + s * 0.064, -Math.sin(t) * s * 0.42, t); }
  // Grand cercle ouvert, dressé face à la rue : deux arcs blancs à gorge lumineuse, gaines sombres.
  for (const t of [0, Math.PI]) {
    const arc = (R, r, de, a1, cotes = 8) => new THREE.TorusGeometry(R * s, r * s, cotes, 40, a1).rotateZ(de + t).rotateY(Math.PI / 2);
    b.add(M.gunmetal(), arc(0.5, 0.04, -1.2, 2.5), 0, yc, 0);
    b.add(M.ceramic(a), arc(0.5, 0.052, -1.12, 0.95, 6), 0, yc, 0);
    b.add(M.ceramic(a), arc(0.5, 0.052, 0.25, 0.85, 6), 0, yc, 0);
    b.add(M.light(a, 1.4), arc(0.452, 0.012, -1.1, 2.3, 6), 0, yc, 0);
  }
  for (const [R, t, axe, v, k] of [[0.39, 0.028, 'y', 0.35, 0], [0.33, 0.026, 'y', -0.5, 1], [0.24, 0.018, 'x', 0.8, 2]]) {
    const g = o.rotor(axe, v, 0, yc, 0), tour = [[Math.PI / 2 - 0.5, 0, 0], [Math.PI / 2 + 0.6, 0, 0], [0.4, 0.3, 0]][k];
    g.add(k === 1 ? M.metal() : M.ceramic(a), tore(R * s, t * s, 72, 6), 0, 0, 0, ...tour);
    g.add(M.light(a, 1.2), tore((R - t * 0.95) * s, s * 0.009, 72, 6), 0, 0, 0, ...tour);
  }
  b.sphere(M.light(a, 1.3), s * 0.07, 0, yc, 0);
  b.sphere(M.glass(), s * 0.13, 0, yc, 0);
  b.cyl(feu, s * 0.012, s * 0.03, yc - y - s * 0.24, 0, y + s * 0.2, 0, 8);
}

// Table : pile de mémoire. Une couche par paquet de colonnes ; les couches allumées suivent le nombre de lignes.
function pile(b, M, e, s, o) {
  const a = couleur(e), y = fondation(b, M, e, s, o), n = nombre(e.features.columns, 12, 3, 6, 14), H = s * 1.2, p = H / n, w = s * 0.74;
  const plein = entre(Math.log10((e.features.rows || 10) + 1) / 6, 0.2, 1);
  for (let i = 0; i < n; i++) {
    const v = y + s * 0.06 + i * p, allumee = (i + 0.5) / n <= plein;
    b.box(i % 2 ? M.gunmetal() : M.deep(), w, p * 0.7, w, 0, v, 0, 0, s * 0.008);
    b.slab(allumee ? M.light(a, 1.1) : M.dark(), w * 0.97, p * 0.3, w * 0.97, 0, v + p * 0.7, 0);
    for (const sg of [-1, 1]) for (let q = -3; q <= 3; q++) {
      b.slab(M.metal(), s * 0.01, p * 0.34, w * 0.07, sg * w * 0.503, v + p * 0.18, q * w * 0.11);
      b.slab(M.metal(), w * 0.07, p * 0.34, s * 0.01, q * w * 0.11, v + p * 0.18, sg * w * 0.503);
    }
  }
  // Interposeur sous la pile, montants d'angle, dissipateur à ailettes.
  b.box(M.ceramic(a), s * 0.86, s * 0.06, s * 0.86, 0, y, 0, 0, s * 0.012);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    b.box(M.ceramic(a), s * 0.1, H + s * 0.1, s * 0.1, i * w * 0.49, y + s * 0.05, j * w * 0.49, 0, s * 0.02);
    b.slab(M.light(a, 1.6), s * 0.018, H * 0.86, s * 0.018, i * (w * 0.49 + s * 0.047), y + s * 0.12, j * (w * 0.49 + s * 0.047));
  }
  const v = y + s * 0.06 + H;
  b.box(M.ceramic(a), w * 1.08, s * 0.06, w * 1.08, 0, v, 0, 0, s * 0.015);
  for (let i = -5; i <= 5; i++) b.slab(M.metal(), w * 0.8, s * 0.09, s * 0.018, 0, v + s * 0.06, i * w * 0.075);
  b.slab(M.light(a, 1.3), w * 0.1, s * 0.1, w * 0.84, 0, v + s * 0.06, 0);
  o.contacts(0.06);
}

// Page : processeur holographique. La page flotte au-dessus de sa puce : bandeau, menu, un bloc par paquet de lignes.
function holographe(b, M, e, s, o) {
  const a = couleur(e), sens = M.sens || 1, y = fondation(b, M, e, s, o), n = entre(Math.round(e.lines / 90), 4, 10), feu = M.light(a, 1.3);
  b.box(M.gunmetal(), s * 0.78, s * 0.1, s * 0.78, 0, y, 0, 0, s * 0.02);
  b.box(M.ceramic(a), s * 0.64, s * 0.07, s * 0.64, 0, y + s * 0.1, 0, 0, s * 0.02);
  b.box(M.chrome(), s * 0.42, s * 0.03, s * 0.42, 0, y + s * 0.17, 0, 0, s * 0.01);
  for (let i = -6; i <= 6; i++) for (const sg of [-1, 1]) {
    b.slab(M.chrome(), s * 0.07, s * 0.05, s * 0.024, sg * s * 0.41, y, i * s * 0.055);
    b.slab(M.chrome(), s * 0.024, s * 0.05, s * 0.07, i * s * 0.055, y, sg * s * 0.41);
  }
  for (const R of [0.26, 0.19, 0.12]) b.ring(feu, R * s, s * 0.009, 0, y + s * 0.2, 0, 48);
  // Quatre projecteurs aux coins de la puce, et l'écran penché qu'ils portent.
  const yc = y + s * 0.86, l = s * 0.96, h = s * 0.74, pente = -sens * 0.2;
  const bloc = (m, u, v, lu, lv, ep, dx = 0) => b.add(m, new THREE.BoxGeometry(ep, lv * h, lu * l).translate(sens * dx, (0.5 - v) * h, (u - 0.5) * l * sens), 0, yc, 0, 0, 0, pente);
  bloc(M.glass(), 0.5, 0.5, 1, 1, s * 0.02);
  for (const v of [0, 1]) bloc(feu, 0.5, v, 1.02, 0.016, s * 0.03);
  for (const u of [0, 1]) bloc(feu, u, 0.5, 0.012, 1, s * 0.03);
  bloc(feu, 0.5, 0.1, 0.92, 0.08, s * 0.014, s * 0.03);
  bloc(M.light(a, 0.5), 0.13, 0.56, 0.17, 0.72, s * 0.012, s * 0.025);
  const rangs = Math.ceil(n / 2);
  for (let i = 0; i < n; i++) bloc(i % 3 ? M.light(a, 0.45) : M.light(a, 0.95), 0.41 + (i % 2) * 0.36, 0.2 + (0.74 * (Math.floor(i / 2) + 0.5)) / rangs, 0.32, (0.74 / rangs) * 0.8, s * 0.014, s * (0.03 + 0.02 * (i % 3)));
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    b.cyl(M.ceramic(a), s * 0.03, s * 0.05, s * 0.12, i * s * 0.26, y + s * 0.17, j * s * 0.26, 8);
    b.sphere(feu, s * 0.026, i * s * 0.26, y + s * 0.3, j * s * 0.26);
  }
  for (const z of [-0.44, 0.44]) b.add(M.ceramic(a), new THREE.BoxGeometry(s * 0.05, s * 0.66, s * 0.05), -sens * s * 0.06, y + s * 0.36, z * s * 0.98);
}

// Composant : mémoire de cristal. Une barrette par paquet d'événements, puces lumineuses prises dans le verre.
function cristaux(b, M, e, s, o) {
  const a = couleur(e), y = fondation(b, M, e, s, o), n = nombre(e.features.events, 12, 4, 4, 8), p = s * 0.74 / n;
  // Fines arêtes très lumineuses, corps de verre : c'est la tranche qui dessine la lamelle, pas une plaque peinte.
  const arete = M.light(a, 1.1), coeur = M.light(a, 0.35);
  b.box(M.gunmetal(), s * 0.62, s * 0.16, s * 0.84, 0, y, 0, 0, s * 0.02);
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * p, h = s * (0.66 + (0.62 * i) / (n - 1)), L = s * 0.5, ep = p * 0.5, v = y + s * 0.2;
    b.box(M.ceramic(a), s * 0.7, s * 0.1, p * 0.72, 0, y + s * 0.12, z, 0, s * 0.012);
    b.slab(M.glass(), L, h, ep, 0, v, z);
    b.slab(coeur, L * 0.9, h * 0.97, ep * 0.06, 0, v, z);
    for (const u of [-1, 1]) for (const w of [-1, 1]) b.slab(arete, s * 0.008, h, s * 0.008, u * L / 2, v, z + w * ep / 2);
    for (const w of [-1, 1]) b.slab(arete, L, s * 0.008, s * 0.008, 0, v + h, z + w * ep / 2);
    for (const u of [-1, 1]) b.slab(arete, s * 0.008, s * 0.008, ep, u * L / 2, v + h, z);
    b.slab(M.light(a, 1.4), L * 1.02, s * 0.05, ep * 1.05, 0, v, z);
    const rangs = 3 + Math.round((h / s) * 4);
    for (let q = 0; q < rangs; q++) for (const u of [-0.27, 0.27]) b.slab(M.deep(), L * 0.3, (h * 0.42) / rangs, ep * 0.34, u * L, v + s * 0.09 + (q * h * 0.86) / rangs, z);
    for (const u of [-1, 1]) b.box(M.gunmetal(), s * 0.06, s * 0.24, p * 0.6, u * s * 0.29, y + s * 0.16, z, 0, s * 0.01);
  }
  // Culées : la basse du côté des petites lamelles, la haute du côté des grandes.
  for (const [sg, H] of [[-1, 0.5], [1, 0.72]]) {
    const culee = [[0.54, 0], [0.54, 0.08], [0.46, H], [0.4, H], [0.38, 0]].map(([x, v]) => [x * s, v * s]);
    b.add(M.ceramic(a), lame(culee, s * 0.56), 0, y, 0, 0, -sg * Math.PI / 2);
    b.add(M.gunmetal(), lame(culee.map(([x, v]) => [x * 0.985, v * 0.8]), s * 0.66), 0, y, 0, 0, -sg * Math.PI / 2);
    b.slab(M.light(a, 1.2), s * 0.4, s * 0.016, s * 0.02, 0, y + H * s, sg * s * 0.43);
  }
}

// Style : prisme photonique. Un octaèdre de verre lévite entre quatre crocs ; la lumière blanche qui le
// traverse en ressort en rayons de couleur, un par paquet de lignes.
function spectre(b, M, e, s, o) {
  const a = couleur(e), y = fondation(b, M, e, s, o), n = entre(Math.round(e.lines / 60), 8, 18), feu = M.light(a, 1.3);
  const teintes = ['#ff3d6e', '#ff8a2b', '#ffe23d', '#2fff86', '#14e0e6', '#2a8cff', '#a04dff'];
  b.lathe(M.ceramic(a), [[0, 0], [s * 0.5, 0], [s * 0.46, s * 0.06], [s * 0.26, s * 0.1], [0, s * 0.1]], 0, y, 0, 8);
  b.ring(feu, s * 0.27, s * 0.012, 0, y + s * 0.1, 0, 48);
  b.cyl(M.light(a, 1.6), s * 0.2, s * 0.2, s * 0.012, 0, y + s * 0.1, 0, 32);
  const R = s * 0.36, h = s * 0.62, yc = y + s * 0.2 + h;
  const g = o.rotor('y', 0.22, 0, yc, 0), sommets = [0, 1, 2, 3].map((i) => new THREE.Vector3(Math.cos(i * TAU / 4) * R, 0, Math.sin(i * TAU / 4) * R));
  g.add(M.glass(), new THREE.OctahedronGeometry(1).scale(R, h, R));
  g.add(M.light(a, 0.4), new THREE.OctahedronGeometry(1).scale(R * 0.45, h * 0.6, R * 0.45));
  g.add(M.light(a, 1.6), new THREE.OctahedronGeometry(1).scale(R * 0.12, h * 0.9, R * 0.12));
  // Arêtes : un filet lumineux de sommet à sommet.
  const filet = (p, q) => {
    const d = q.clone().sub(p), c = p.clone().add(q).multiplyScalar(0.5);
    g.poser(feu, new THREE.CylinderGeometry(s * 0.007, s * 0.007, d.length(), 5), c.x, c.y, c.z, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  };
  sommets.forEach((p, i) => { filet(p, sommets[(i + 1) % 4]); for (const v of [-h, h]) filet(p, new THREE.Vector3(0, v, 0)); });
  // Crocs aux diagonales, pointe allumée.
  const croc = [[0.42, 0], [0.62, 0], [0.6, 0.12], [0.5, 0.86], [0.44, 0.4]].map(([x, v]) => [x * s, v * s]);
  const pointe = [[0.466, 0.6], [0.54, 0.6], [0.502, 0.9]].map(([x, v]) => [x * s, v * s]);
  for (let i = 0; i < 4; i++) {
    const t = TAU / 8 + i * TAU / 4;
    b.add(M.ceramic(a), lame(croc, s * 0.11), 0, y, 0, 0, t);
    b.add(feu, lame(pointe, s * 0.12), 0, y, 0, 0, t);
  }
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) * TAU) / n, c = Math.cos(t), d = -Math.sin(t), k = M.light(teintes[i % teintes.length], 1.2);
    b.cyl(k, s * 0.005, s * 0.005, s * (0.35 + 0.5 * (((i * 5) % n) / n)), c * s * 0.42, y + s * 0.06, d * s * 0.42, 5);
    b.slab(k, s * 0.12, s * 0.012, s * 0.02, c * s * 0.35, y + s * 0.085, d * s * 0.35, t);
  }
}

export const TITANS = {
  class: [neuronal, texte('Neural processor', 'Processeur neuronal')],
  functions: [graphique, texte('Giant graphics card', 'Carte graphique géante')],
  routes: [photonique, texte('Photonic router', 'Routeur photonique')],
  model: [quantique, texte('Quantum computer', 'Ordinateur quantique')],
  test: [etalonnage, texte('Calibration rig', 'Banc d’étalonnage')],
  table: [pile, texte('Memory stack', 'Pile de mémoire')],
  page: [holographe, texte('Holographic processor', 'Processeur holographique')],
  component: [cristaux, texte('Crystal memory', 'Mémoire de cristal')],
  style: [spectre, texte('Photonic prism', 'Prisme photonique')],
};
