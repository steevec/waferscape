// Dégager la vue sur un bâtiment : quand ses voisins le cachent, « Voir sur le wafer » et la recherche
// essaient d'autres directions, de la plus proche de la vue actuelle à la plus éloignée, et s'arrêtent à la
// première qui convient. Calculé au geste seulement, jamais par image.
// Sans DOM ni three.js : se calcule et se teste hors navigateur (scripts/degagement.test.js). L'axe y monte ; une direction va du bâtiment vers la caméra.

// Assez dégagé : l'essentiel du bâtiment, et de quoi suivre le cadre ambre au sol.
const CORPS = 0.8, TRAIT = 0.5;
export const degage = ({ corps, trait }) => corps >= CORPS && trait >= TRAIT;

// Part vue parmi les points que le bâtiment ne se cache pas à lui-même : un point derrière son propre mur
// ne dit rien des voisins. `etats` : 'libre', 'voisin' ou 'soi'.
export function partVue(etats) {
  const libres = etats.filter((e) => e === 'libre').length, caches = etats.filter((e) => e === 'voisin').length;
  return libres + caches ? libres / (libres + caches) : 1;
}

// Relief d'un bâtiment : la hauteur la plus haute de chaque case d'une grille posée sur son emprise, dans son repère.
// Un bâtiment est plein sous son toit : c'est assez pour savoir s'il cache un point, et bien moins cher que de
// croiser ses triangles (mesuré le 24/12/2026 : jusqu'à 2,4 s par geste au lancer de rayons sur un gros projet).
// `geometries` : celles de three.js, dont on ne lit que l'index et les positions.
const CASES = 32;
export function releverRelief(geometries, min, max) {
  const hauts = new Float32Array(CASES * CASES).fill(min[1]);
  const px = (max[0] - min[0]) / CASES || 1, pz = (max[2] - min[2]) / CASES || 1;
  const rang = (v, m, pas) => Math.min(CASES - 1, Math.max(0, Math.floor((v - m) / pas)));
  const monter = (i, j, y) => { const n = j * CASES + i; if (y > hauts[n]) hauts[n] = y; };
  for (const { index, attributes: { position: p } } of geometries) {
    const total = index ? index.count : p.count, sommet = (k) => (index ? index.getX(k) : k);
    for (let t = 0; t + 2 < total; t += 3) {
      const a = sommet(t), b = sommet(t + 1), c = sommet(t + 2);
      const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a), bx = p.getX(b), by = p.getY(b), bz = p.getZ(b), cx = p.getX(c), cy = p.getY(c), cz = p.getZ(c);
      // Les sommets d'abord : un triangle plus petit qu'une case, ou debout, n'en couvre aucun centre.
      monter(rang(ax, min[0], px), rang(az, min[2], pz), ay);
      monter(rang(bx, min[0], px), rang(bz, min[2], pz), by);
      monter(rang(cx, min[0], px), rang(cz, min[2], pz), cy);
      const aire = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(aire) < 1e-9) continue;
      const i1 = rang(Math.max(ax, bx, cx), min[0], px), j1 = rang(Math.max(az, bz, cz), min[2], pz);
      for (let j = rang(Math.min(az, bz, cz), min[2], pz); j <= j1; j++) for (let i = rang(Math.min(ax, bx, cx), min[0], px); i <= i1; i++) {
        const x = min[0] + (i + 0.5) * px, z = min[2] + (j + 0.5) * pz;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / aire, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / aire;
        if (u >= 0 && v >= 0 && u + v <= 1) monter(i, j, u * ay + v * by + (1 - u - v) * cy);
      }
    }
  }
  return { pas: Math.min(px, pz), hauteur: (x, z) => hauts[rang(z, min[2], pz) * CASES + rang(x, min[0], px)] };
}

// Le segment de `p` à `q` (repère du bâtiment) passe-t-il dans son volume ? Sa boîte d'abord, puis son relief,
// parcouru par demi-case.
export function coupe(volume, p, q) {
  const { min, max } = volume;
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = q[k] - p[k];
    if (Math.abs(d) < 1e-9) { if (p[k] < min[k] || p[k] > max[k]) return false; continue; }
    const a = (min[k] - p[k]) / d, b = (max[k] - p[k]) / d;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    if (t0 >= t1) return false;
  }
  const relief = volume.relief, dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
  const n = Math.max(1, Math.ceil(((t1 - t0) * Math.hypot(dx, dz)) / (relief.pas / 2)));
  for (let i = 0; i < n; i++) {
    const t = t0 + ((i + 0.5) / n) * (t1 - t0);
    if (p[1] + t * dy < relief.hauteur(p[0] + t * dx, p[2] + t * dz)) return true;
  }
  return false;
}

// Points du cadre au sol, dans le repère du bâtiment : coins et milieux des côtés, `ecart` au-dehors du socle.
export function pointsDuCadre(demiX, demiZ, ecart) {
  const x = demiX + ecart, z = demiZ + ecart;
  return [[-x, -z], [0, -z], [x, -z], [x, 0], [x, z], [0, z], [-x, z], [-x, 0]];
}

// Directions à essayer, la vue actuelle en tête, puis par écart croissant avec elle. La vue tourne autour de la
// verticale et se relève, sans jamais s'abaisser (les voisins cacheraient davantage) ni tomber à pic : à moins
// de 20 degrés de la verticale, on ne lit plus que des toits.
const PAS_TOUR = Math.PI / 9, PAS_HAUT = 0.17, PIC = 0.35;
export function directionsEssayees([x, y, z]) {
  const n = Math.hypot(x, y, z), polaire = Math.acos(y / n), azimut = Math.atan2(x, z);
  const essais = [];
  for (let p = polaire; p === polaire || p >= PIC; p -= PAS_HAUT) {
    for (let k = -8; k <= 9; k++) {
      const a = azimut + k * PAS_TOUR;
      const d = k || p !== polaire ? [Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)] : [x / n, y / n, z / n];
      const cos = (d[0] * x + d[1] * y + d[2] * z) / n;
      essais.push({ direction: d, ecart: k || p !== polaire ? Math.acos(Math.min(1, Math.max(-1, cos))) : 0 });
    }
  }
  return essais.sort((a, b) => a.ecart - b.ecart);
}

// `mesurer(direction)` rend { corps, trait }, deux parts entre 0 et 1. Rend la première direction dégagée, sinon la
// meilleure : à visibilité voisine, celle qui dépayse le moins.
export function choisirDirection(direction, mesurer) {
  let mieux = null;
  for (const essai of directionsEssayees(direction)) {
    const mesure = mesurer(essai.direction);
    if (degage(mesure)) return { ...essai, mesure, degage: true };
    const note = Math.min(1, mesure.corps / CORPS) * 2 + Math.min(1, mesure.trait / TRAIT) - 0.2 * essai.ecart;
    if (!mieux || note > mieux.note) mieux = { ...essai, mesure, note, degage: false };
  }
  return mieux;
}
