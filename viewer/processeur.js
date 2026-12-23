// Processeur monumental : la puce du futur qui lévite au-dessus de l'interface, au centre du wafer.
// Quatre pylônes portent l'anneau de couronnement ; un faisceau monte du cristal du cœur, traverse la
// puce et sort par l'anneau. Tout est à l'échelle du rayon R du cœur, et l'ensemble est ajouré : la
// ville derrière reste visible entre les pylônes.
// Décor de l'interface (même propriétaire, même fiche) ; concept : planche DALL-E du 23/12/2026.
import * as THREE from 'three';

const TAU = Math.PI * 2, AMBRE = '#ff9c34';

// sol : dessus du tambour ; centre : hauteur du cristal ; rotor(axe, vitesse, y) rend un constructeur
// dont les pièces tournent autour de l'axe du cœur.
export function processeur(b, M, a, R, sol, centre, rotor) {
  const feu = M.light(a, 1.3), ambre = M.light(AMBRE, 1.2), blanc = M.ceramic(a, 2);
  const bas = centre + R * 0.42, cime = centre + R * 1.3, h = cime - sol;

  // Pylônes : pied évasé, fût penché vers l'axe, âme sombre et longue fente ambrée sur les deux flancs.
  const lame = (points, ep) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * R, y * h))), { depth: ep, bevelEnabled: false }).translate(0, 0, -ep / 2);
  const fut = [[0.72, 0], [1.04, 0], [1.02, 0.07], [0.95, 0.2], [0.9, 0.52], [0.8, 0.84], [0.76, 1.06], [0.68, 1.08], [0.66, 0.98], [0.72, 0.74], [0.79, 0.42], [0.8, 0.2]];
  const ame = [[0.83, 0.2], [0.93, 0.2], [0.88, 0.52], [0.78, 0.84], [0.73, 0.84], [0.78, 0.62], [0.83, 0.4]];
  const fente = [[0.865, 0.24], [0.885, 0.24], [0.85, 0.52], [0.77, 0.78], [0.755, 0.78], [0.83, 0.52]];
  const dos = [[0.95, 0.24], [0.965, 0.24], [0.915, 0.53], [0.815, 0.84], [0.8, 0.84], [0.9, 0.52]];
  for (let i = 0; i < 4; i++) {
    const t = Math.PI / 4 + i * TAU / 4, c = Math.cos(t), s = -Math.sin(t);
    b.add(blanc, lame(fut, R * 0.12), 0, sol, 0, 0, t);
    b.add(M.deep(), lame(ame, R * 0.135), 0, sol, 0, 0, t);
    b.add(ambre, lame(fente, R * 0.142), 0, sol, 0, 0, t);
    b.add(feu, lame(dos, R * 0.03), 0, sol, 0, 0, t);
    b.box(M.gunmetal(), R * 0.36, R * 0.07, R * 0.26, c * R * 0.88, sol, s * R * 0.88, t, R * 0.02);
    for (const g of [-1, 1]) b.slab(ambre, R * 0.24, R * 0.014, R * 0.014, c * R * 0.88 + Math.sin(t) * g * R * 0.1, sol + R * 0.07, s * R * 0.88 + Math.cos(t) * g * R * 0.1, t);
    // Rayon du moyeu : il relie l'anneau de couronnement à la sortie du faisceau.
    b.box(M.gunmetal(), R * 0.5, R * 0.03, R * 0.035, c * R * 0.42, cime - R * 0.03, s * R * 0.42, t, R * 0.006);
  }

  // Anneau de couronnement, segmenté, une fente ambrée sur deux.
  b.lathe(blanc, [[R * 0.64, 0], [R * 0.73, 0], [R * 0.75, R * 0.03], [R * 0.73, R * 0.07], [R * 0.64, R * 0.07]], 0, cime - R * 0.05, 0, 96);
  for (let i = 0; i < 32; i++) {
    const t = ((i + 0.5) / 32) * TAU, c = Math.cos(t), s = -Math.sin(t);
    b.slab(i % 2 ? ambre : M.deep(), R * 0.012, R * 0.022, R * 0.1, c * R * 0.745, cime - R * 0.031, s * R * 0.745, t);
    b.slab(i % 2 ? M.deep() : ambre, R * 0.012, R * 0.022, R * 0.09, c * R * 0.638, cime - R * 0.026, s * R * 0.638, t);
    b.slab(M.dark(), R * 0.07, R * 0.006, R * 0.02, c * R * 0.685, cime + R * 0.02, s * R * 0.685, t);
  }
  b.lathe(blanc, [[R * 0.12, 0], [R * 0.2, 0], [R * 0.18, R * 0.1], [R * 0.13, R * 0.13]], 0, cime - R * 0.06, 0, 8);
  b.ring(feu, R * 0.13, R * 0.012, 0, cime + R * 0.08, 0, 32);

  // Faisceau : quatre filets et un fût de verre, du cristal à la puce puis de la puce au ciel.
  const haut = bas + R * 0.06, sommet = cime + R * 0.42;
  for (const [y0, y1, r] of [[centre + R * 0.1, bas, 0.07], [haut + R * 0.05, sommet, 0.085]]) {
    b.cyl(M.glass(), R * r * 1.25, R * r * 1.25, y1 - y0, 0, y0, 0, 20);
    b.cyl(M.light(a, 1.6), R * 0.016, R * 0.03, y1 - y0, 0, y0, 0, 10);
    for (let i = 0; i < 4; i++) { const t = i * TAU / 4; b.cyl(feu, R * 0.007, R * 0.01, (y1 - y0) * 0.94, Math.cos(t) * r * R, y0, Math.sin(t) * r * R, 6); }
  }

  // Puce : substrat, cadre, broches repliées, pistes ambrées vers la matrice, condensateurs aux angles.
  const C = R * 0.84, m = C / 2;
  b.box(M.gunmetal(), C, haut - bas, C, 0, bas, 0, 0, R * 0.012);
  b.box(M.deep(), C * 0.7, R * 0.05, C * 0.7, 0, bas - R * 0.05, 0, 0, R * 0.01);
  b.slab(feu, C * 0.5, R * 0.012, C * 0.5, 0, bas - R * 0.06, 0);
  for (const g of [-1, 1]) {
    b.slab(feu, C * 0.98, R * 0.01, R * 0.008, 0, haut, g * m * 0.97);
    b.slab(feu, R * 0.008, R * 0.01, C * 0.98, g * m * 0.97, haut, 0);
    for (let i = -8; i <= 8; i++) {
      const u = i * C * 0.055, or = i % 2 ? ambre : M.chrome();
      b.slab(or, R * 0.05, R * 0.018, R * 0.022, g * (m + R * 0.02), bas + R * 0.02, u);
      b.slab(or, R * 0.014, R * 0.1, R * 0.022, g * (m + R * 0.045), bas - R * 0.075, u);
      b.slab(or, R * 0.022, R * 0.018, R * 0.05, u, bas + R * 0.02, g * (m + R * 0.02));
      b.slab(or, R * 0.022, R * 0.1, R * 0.014, u, bas - R * 0.075, g * (m + R * 0.045));
      if (Math.abs(i) > 6) continue;
      const L = R * (0.12 - 0.028 * (Math.abs(i) % 3));
      b.slab(i % 3 ? M.metal() : ambre, L, R * 0.006, R * 0.008, g * (R * 0.25 + L / 2), haut, i * R * 0.032);
      b.slab(i % 3 ? M.metal() : ambre, R * 0.008, R * 0.006, L, i * R * 0.032, haut, g * (R * 0.25 + L / 2));
    }
    for (const k of [-1, 1]) {
      b.box(blanc, R * 0.1, R * 0.035, R * 0.1, g * R * 0.32, haut, k * R * 0.32, 0, R * 0.008);
      b.slab(feu, R * 0.06, R * 0.006, R * 0.06, g * R * 0.32, haut + R * 0.035, k * R * 0.32);
    }
  }
  b.slab(ambre, R * 0.5, R * 0.012, R * 0.5, 0, haut, 0);
  b.box(M.deep(), R * 0.46, R * 0.03, R * 0.46, 0, haut, 0, 0, R * 0.008);
  b.slab(ambre, R * 0.36, R * 0.012, R * 0.36, 0, haut + R * 0.03, 0);
  b.box(M.gunmetal(), R * 0.33, R * 0.035, R * 0.33, 0, haut + R * 0.03, 0, 0, R * 0.012);

  // Anneaux porteurs : l'un autour de la puce, l'autre sous le couronnement, en sens inverse.
  for (const [ray, y, v, n, lum] of [[0.66, bas - R * 0.02, 0.1, 24, ambre], [0.46, cime - R * 0.26, -0.18, 16, feu]]) {
    const g = rotor('y', v, y);
    g.lathe(M.metal(), [[(ray - 0.03) * R, -R * 0.015], [(ray + 0.02) * R, -R * 0.015], [(ray + 0.02) * R, R * 0.02], [(ray - 0.03) * R, R * 0.02]], 0, 0, 0, 96);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU, c = Math.cos(t), s = -Math.sin(t);
      if (i % 4 === 0) g.box(blanc, R * 0.075, R * 0.06, R * 0.09, c * (ray - 0.005) * R, -R * 0.03, s * (ray - 0.005) * R, t, R * 0.01);
      else g.slab(lum, R * 0.008, R * 0.014, (R * ray * TAU / n) * 0.8, c * (ray + 0.021) * R, -R * 0.005, s * (ray + 0.021) * R, t);
      g.slab(M.dark(), R * 0.03, R * 0.005, R * 0.012, c * (ray - 0.005) * R, R * 0.02, s * (ray - 0.005) * R, t);
    }
  }
}
