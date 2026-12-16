// Kit de pièces procédural : chaque genre d'élément a son bâtiment, assemblé à partir de primitives
// (blocs biseautés, profils de révolution, tores, sphères). Tout ce qui varie vient de l'élément :
//   - l'emprise et la hauteur suivent la taille du fichier ou de la table ;
//   - le nombre de modules (aérations, panneaux, tuyaux, antennes) suit la complexité ;
//   - certains modules signalent un trait précis du code (SQL -> cuves, routes -> antenne, tests -> turbine).
// Le tirage est déterministe (graine = identifiant) : un même code redonne toujours le même bâtiment.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ACCENT, niveauDe } from './materials.js';
import { profile } from './variants.js';
import { completer } from './layout.js';

export function seeded(str) {
  let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  let s = h >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Coordonnées de texture « boîte » en unités du monde : les joints gardent la même taille sur un
// petit pavillon et sur une tour, au lieu d'être étirés face par face.
// parFace : géométrie non indexée, la projection est choisie par triangle (normale de la face).
const _fa = new THREE.Vector3(), _fb = new THREE.Vector3(), _fc = new THREE.Vector3();
function boxUV(geo, tile = 9, parFace = false) {
  const p = geo.attributes.position, n = geo.attributes.normal; const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    if (parFace && i % 3 === 0) { _fa.fromBufferAttribute(p, i); _fb.fromBufferAttribute(p, i + 1).sub(_fa); _fc.fromBufferAttribute(p, i + 2).sub(_fa); _fb.cross(_fc).normalize(); }
    const ax = Math.abs(parFace ? _fb.x : n.getX(i)), ay = Math.abs(parFace ? _fb.y : n.getY(i)), az = Math.abs(parFace ? _fb.z : n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

// Accumule des géométries par matière, puis les fusionne : un bâtiment = quelques maillages.
export class Builder {
  constructor() { this.parts = new Map(); }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _m.compose(_p, _q, _s);
    const g = (geo.index ? geo.toNonIndexed() : geo); g.applyMatrix4(_m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }
  // Bloc biseauté posé sur y (y = base du bloc).
  box(mat, w, h, d, x, y, z, ry = 0, bevel = 0.12) {
    const r = Math.max(0.005, Math.min(bevel, w / 2.2, h / 2.2, d / 2.2));
    return this.add(mat, boxUV(new RoundedBoxGeometry(w, h, d, 2, r)), x, y + h / 2, z, 0, ry, 0);
  }
  // Pavé net (lumières, fentes) : moins de sommets qu'un bloc biseauté.
  slab(mat, w, h, d, x, y, z, ry = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, 0, ry, 0); }
  cyl(mat, rt, rb, h, x, y, z, seg = 28, rx = 0, rz = 0) { return this.add(mat, boxUV(new THREE.CylinderGeometry(rt, rb, h, seg)), x, y + h / 2, z, rx, 0, rz); }
  // Normales de face : lissées sur le profil, elles s'interpolaient en dents de scie sur les
  // grands disques plats (triangles en éventail jusqu'au centre).
  // Le profil doit tourner dans le sens trigonométrique (r, y) pour que les faces regardent dehors ;
  // un profil parcouru à l'envers est retourné (sinon on voit l'intérieur, et le fond se bat avec le sol).
  lathe(mat, pts, x, y, z, seg = 48) {
    let aire = 0; for (let i = 0; i < pts.length; i++) { const [r0, y0] = pts[i], [r1, y1] = pts[(i + 1) % pts.length]; aire += r0 * y1 - r1 * y0; }
    if (aire < 0) pts = [...pts].reverse();
    const g = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg).toNonIndexed(); g.computeVertexNormals();
    return this.add(mat, boxUV(g, 9, true), x, y, z);
  }
  ring(mat, R, tube, x, y, z, seg = 64) { return this.add(mat, new THREE.TorusGeometry(R, tube, 8, seg), x, y, z, Math.PI / 2, 0, 0); }
  sphere(mat, r, x, y, z, half = false) { return this.add(mat, new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI), x, y, z); }
  build(owner) {
    const group = new THREE.Group();
    for (const [mat, geos] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
      const emissive = !mat.emissiveMap && mat.emissiveIntensity > 0 && mat.emissive && mat.emissive.getHex() !== 0;
      // La carte d'ombre ignore l'opacité : un verre translucide y laisserait une ombre pleine, comme un panneau.
      mesh.castShadow = !emissive && !mat.transmission && !mat.transparent; mesh.receiveShadow = !emissive;
      mesh.userData.owner = owner;
      group.add(mesh);
      for (const g of geos) g.dispose();
    }
    return group;
  }
}

// Petits modules posés sur un toit rectangulaire (w × d à la hauteur y) : leur nombre dit la complexité.
function roofModules(b, M, r, n, w, d, y, accent) {
  for (let i = 0; i < n; i++) {
    const kind = r();
    const sx = w * (0.12 + r() * 0.22), sz = d * (0.12 + r() * 0.22);
    const x = (r() - 0.5) * (w - sx) * 0.85, z = (r() - 0.5) * (d - sz) * 0.85;
    if (kind < 0.4) { // caisson avec grille
      const h = 0.2 + r() * 0.5;
      b.box(M.ceramic(), sx, h, sz, x, y, z, 0, 0.05);
      b.slab(M.dark(), sx * 0.7, 0.03, sz * 0.7, x, y + h, z);
    } else if (kind < 0.65) { // aération ronde
      const rr = Math.min(sx, sz) * 0.4;
      b.cyl(M.ceramic(), rr, rr * 1.1, 0.25, x, y, z, 20);
      b.cyl(M.deep(), rr * 0.75, rr * 0.75, 0.03, x, y + 0.25, z, 20);
    } else if (kind < 0.85) { // tuyaux couchés
      const rr = 0.06 + r() * 0.06;
      b.cyl(M.metal(), rr, rr, sx * 1.4, x, y + rr, z, 10, 0, Math.PI / 2);
      b.cyl(M.metal(), rr, rr, sx * 1.4, x, y + rr, z + rr * 2.6, 10, 0, Math.PI / 2);
    } else { // balise lumineuse
      b.box(M.ceramic(), sx * 0.6, 0.35, sz * 0.6, x, y, z, 0, 0.04);
      b.slab(M.light(accent), sx * 0.5, 0.05, sz * 0.5, x, y + 0.35, z);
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
    b.slab(M.light(a, 0.9), s * 0.06, hj * 0.7, ep * 1.12, s * 0.45, 0.22 + hj * 0.12, z);
    b.slab(M.light(a, 0.6), s * 0.8, 0.04, ep * 0.4, 0, 0.22 + hj, z);
    for (let q = 0; q < 3; q++) b.slab(M.chrome(), 0.12, 0.12, ep * 0.5, -s * 0.3 + q * s * 0.2, 0.22 + hj, z);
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
  if ((e.features.externalCalls || 0) > 0) { b.cyl(M.metal(), 0.04, 0.05, 1.0, -s * 0.38, 0.3 + H, -d * 0.38, 8); b.sphere(M.light(a, 1.4), 0.07, -s * 0.38, 1.35 + H, -d * 0.38); }
  return H;
}

// Fonctions : baie de serveurs, une lame par paquet de fonctions, grille et filet lumineux en façade.
function rack(b, M, e, s, r) {
  const a = ACCENT[e.kind], c = e.complexity;
  const k = 2 + Math.min(5, Math.round((e.features.functions || 4) / 5)), sw = s / k, h = Math.min(3.4, 1.4 + Math.sqrt(e.lines) * 0.11);
  b.box(M.ceramic(a), s * 1.1, 0.3, s * 1.1, 0, 0, 0, 0, 0.1);
  for (let j = 0; j < k; j++) {
    const z = -s / 2 + sw * (j + 0.5), hj = h * (0.8 + r() * 0.3);
    b.box(M.ceramic(a), s, hj, sw * 0.86, 0, 0.3, z, 0, Math.min(0.18, sw * 0.12));
    b.box(M.deep(), 0.08, hj * 0.72, sw * 0.5, s / 2 + 0.01, 0.3 + hj * 0.12, z, 0, 0.02);
    const fentes = Math.round(3 + c * 9);
    for (let i = 0; i < fentes; i++) b.slab(M.dark(), 0.06, 0.04, sw * 0.46, s / 2 + 0.06, 0.3 + hj * (0.15 + (0.66 * i) / fentes), z);
    b.slab(M.light(a), 0.05, hj * 0.66, 0.05, s / 2 + 0.07, 0.3 + hj * 0.15, z + sw * 0.3);
    b.box(M.ceramic(a), s * 0.9, 0.18, sw * 0.66, 0, 0.3 + hj, z, 0, 0.05);
    if (r() < c) roofModules(b, M, r, 1, s * 0.8, sw * 0.6, 0.48 + hj, a);
  }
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
  roofModules(b, M, r, Math.round(c * 4), s * 0.9, s * 0.9, h, a);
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

function contacts(b, M, e, s) {
  const n = e.features.foreignKeys || 0;
  for (let k = 0; k < n; k++) b.slab(M.metal(), 0.2, 0.1, 0.14, s / 2, 0.06, s * ((k + 1) / (n + 1) - 0.5));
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
    contacts(b, M, e, s);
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
  if ((e.features.fetch || 0) > 3) { b.cyl(M.metal(), 0.04, 0.04, 0.8, -w * 0.32, top, d * 0.28, 8); b.sphere(M.light(a, 1.3), 0.08, -w * 0.32, top + 0.85, d * 0.28); }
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
  roofModules(b, M, r, Math.round(c * 4), w * 0.8, d * 0.3, 0.3 + h, a);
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
  const n = 2 + Math.round(c * 1.5);
  const pts = [[0, sol]], anneaux = [];
  for (let k = 0; k < n; k++) {
    const ri = R * (0.24 + (0.74 * k) / n), ro = R * (0.24 + (0.74 * (k + 1)) / n) - R * 0.04;
    const hk = (5.2 - k * (3.1 / Math.max(1, n - 1))) * H;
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
      if (i % 4 === 0) b.slab(M.light(a, 0.7), 0.05, 0.22, 0.32, ct * (ro + 0.01), Math.max(sol + 0.05, hk - 0.6), st * (ro + 0.01), t);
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
  // Centre : puits, flèche, dôme ; le gyroscope tourne (pièces animées à part).
  b.cyl(M.deep(), R * 0.23, R * 0.23, 0.1, 0, sol, 0, 48);
  b.cyl(M.metal(), R * 0.06, R * 0.11, 0.6 * H, 0, sol + 0.1, 0, 24);
  // Cristal : coque de verre à facettes, noyau incandescent à facettes plus petit.
  const centre = 5.2 * H + R * 0.13;
  b.add(M.glass(), new THREE.IcosahedronGeometry(R * 0.12, 1), 0, centre, 0, 0.3, 0.2, 0);
  b.add(M.light('#57cfff', 1.5), new THREE.IcosahedronGeometry(R * 0.06, 1), 0, centre, 0);
  for (let i = 0; i < 9; i++) {
    const fil = M.light(i % 3 ? '#159fff' : '#ffae4c', 0.75);
    b.add(fil, new THREE.TorusGeometry(R * 0.195, 0.035, 6, 80), 0, centre, 0, i * 0.43, i * 0.73, 0);
  }
  b.ring(M.light(a, 1.0), R * 0.2, 0.05, 0, sol + 0.15, 0, 64);
  b.cyl(M.ceramic(a, 2), 0.25, 0.35, 0.4 * H, 0, sol + 0.1 + R * 0.21, 0, 16);
  b.cyl(M.metal(), 0.05, 0.12, (2.2 + c * 2) * H, 0, sol + 0.5 + R * 0.21, 0, 10);
  b.sphere(M.light(a, 1.5), 0.12, 0, sol + 0.5 + (2.2 + c * 2) * H + R * 0.21, 0);
  const groupe = b.build(e);
  const rotors = [];
  for (const [rad, ax, v] of [[R * 0.15, 'x', 0.6], [R * 0.12, 'z', -0.9], [R * 0.17, 'y', 0.25]]) {
    const g = new Builder();
    g.add(M.metal(), new THREE.TorusGeometry(rad, 0.06, 8, 64), 0, 0, 0, Math.PI / 2, 0, 0);
    g.add(M.light(a, 0.7), new THREE.TorusGeometry(rad, 0.02, 6, 64), 0, 0.07, 0, Math.PI / 2, 0, 0);
    const o = g.build(e); o.position.set(0, centre, 0);
    // Carte d'ombre figée au premier rendu (main.js) : une pièce qui tourne n'y projette rien.
    o.traverse((m) => { if (m.isMesh) m.castShadow = false; }); groupe.add(o); rotors.push({ obj: o, ax, v });
  }
  groupe.userData.rotors = rotors;
  return groupe;
}

const PAR_GENRE = { class: tower, routes: domeStation, functions: rack, model: chip, test: turbine, table: tank, page: pavilion, component: pavilion, style: pavilion };

export function buildElement(M, e, size) {
  e = completer(e); // appels directs (hors disposition) : un élément incomplet reste constructible
  const b = new Builder(), r = seeded(e.id);
  const { key, base } = profile(e);
  const part = M.parts?.get(key) || M.parts?.get(base);
  if (part) {
    b.box(M.deep(), size, 0.12, size, 0, 0, 0, 0, 0.06);
    for (const sign of [-1, 1]) {
      b.slab(M.light(ACCENT[e.kind]), 0.05, 0.07, size * 0.65, sign * size / 2, 0.03, 0);
    }
    if (e.kind === 'table') contacts(b, M, e, size);
    const group = b.build(e);
    for (const template of part) {
      const mesh = template.clone();
      mesh.scale.setScalar(size);
      mesh.position.y = 0.12;
      mesh.userData.owner = e;
      group.add(mesh);
    }
    return group;
  }
  // La coque de chaque bâtiment prend la texture de son niveau de complexité.
  const niveau = niveauDe(e.complexity), Me = { ...M, ceramic: (t) => M.ceramic(t, t ? niveau : 1) };
  (PAR_GENRE[e.kind] || tower)(b, Me, e, size, r);
  return b.build(e);
}
