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

export function seeded(str) {
  let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  let s = h >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Coordonnées de texture « boîte » en unités du monde : les joints gardent la même taille sur un
// petit pavillon et sur une tour, au lieu d'être étirés face par face.
function boxUV(geo, tile = 9) {
  const p = geo.attributes.position, n = geo.attributes.normal; const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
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
  lathe(mat, pts, x, y, z, seg = 48) { return this.add(mat, boxUV(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg)), x, y, z); }
  ring(mat, R, tube, x, y, z, seg = 64) { return this.add(mat, new THREE.TorusGeometry(R, tube, 8, seg), x, y, z, Math.PI / 2, 0, 0); }
  sphere(mat, r, x, y, z, half = false) { return this.add(mat, new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI), x, y, z); }
  build(owner) {
    const group = new THREE.Group();
    for (const [mat, geos] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
      const emissive = !mat.emissiveMap && mat.emissiveIntensity > 0 && mat.emissive && mat.emissive.getHex() !== 0;
      mesh.castShadow = !emissive && !mat.transmission; mesh.receiveShadow = !emissive;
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

// Panneaux rapportés sur les façades (bâtiments complexes : la coque se charge de modules).
function facadeModules(b, M, r, n, w, d, h0, h1) {
  for (let i = 0; i < n; i++) {
    const face = Math.floor(r() * 3), pw = 0.3 + r() * 0.6, ph = 0.3 + r() * 0.9, y = h0 + r() * (h1 - h0 - ph);
    if (face === 0) b.box(M.ceramic(), 0.12, ph, pw, w / 2 + 0.04, y, (r() - 0.5) * (d - pw), 0, 0.03);
    else b.box(M.ceramic(), pw, ph, 0.12, (r() - 0.5) * (w - pw), y, (face === 1 ? 1 : -1) * (d / 2 + 0.04), 0, 0.03);
  }
}

// ---- Bâtiments par genre -------------------------------------------------------------------------

// Classe : tour à gradins. Un gradin de plus par palier de complexité (retraits successifs), des
// fûts d'angle qui tiennent chaque gradin, des étages alternant bandeau de céramique et baie
// sombre à lames (une lame par paquet de méthodes), une couronne technique au sommet.
// Variante : tour octogonale, fût cerclé d'anneaux lumineux, flèche pour les plus complexes.
function towerOcto(b, M, e, s, r) {
  const a = ACCENT[e.kind] || '#ffffff', c = e.complexity, R = s * 0.5;
  const etages = Math.max(3, Math.min(12, Math.round(2 + (e.features.methods || 4) / 2))), H = 3.4 + Math.sqrt(e.lines) * 0.3, ef = H / etages;
  b.cyl(M.ceramic(a), R * 1.15, R * 1.2, 0.3, 0, 0, 0, 8);
  let y = 0.3, rr = R;
  for (let i = 0; i < etages; i++) {
    if (c > 0.5 && i === Math.floor(etages * 0.65)) rr *= 0.8;
    b.cyl(M.ceramic(a), rr, rr, ef * 0.6, 0, y, 0, 8);
    b.cyl(M.deep(), rr * 0.93, rr * 0.93, ef * 0.4, 0, y + ef * 0.6, 0, 8);
    if (i % 2 === 0 || c > 0.6) b.ring(M.light(a, 0.8), rr * 0.95, 0.03, 0, y + ef * 0.8, 0, 8);
    y += ef;
  }
  b.cyl(M.ceramic(a), rr * 1.05, rr * 0.7, 0.5, 0, y, 0, 8);
  if (c > 0.45) { b.cyl(M.metal(), 0.06, rr * 0.25, 1.2 + c * 2, 0, y + 0.5, 0, 8); b.sphere(M.light(a, 1.4), 0.08, 0, y + 1.75 + c * 2, 0); }
  facadeModules(b, M, r, Math.round(c * 6), rr * 1.4, rr * 1.4, 0.5, H * 0.6);
}

function tower(b, M, e, s, r) {
  if (r() < 0.35) return towerOcto(b, M, e, s, r);
  const a = ACCENT[e.kind] || '#ffffff', c = e.complexity;
  const etages = Math.max(3, Math.min(14, Math.round(2 + (e.features.methods || 4) / 2)));
  const H = 3.2 + Math.sqrt(e.lines) * 0.32;
  const gradins = 1 + (c > 0.35 ? 1 : 0) + (c > 0.7 ? 1 : 0);
  b.box(M.ceramic(a), s * 1.16, 0.18, s * 1.16, 0, 0, 0, 0, 0.06);
  b.box(M.dark(), s * 1.06, 0.12, s * 1.06, 0, 0.18, 0, 0, 0.03);
  let y = 0.3, w = s, reste = etages;
  for (let g = 0; g < gradins; g++) {
    const n = g === gradins - 1 ? reste : Math.max(1, Math.round(etages * (g === 0 ? 0.5 : 0.6) * (gradins === 3 && g === 0 ? 0.9 : 1)));
    reste -= n; const fh = (H * n) / etages, ef = fh / n, pil = Math.max(0.16, w * 0.13);
    // fûts d'angle
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.box(M.ceramic(a), pil, fh, pil, sx * (w / 2 - pil / 2), y, sz * (w / 2 - pil / 2), 0, 0.04);
    const wi = w - pil * 0.6, lames = Math.max(2, Math.min(9, Math.round((e.features.methods || 4) / 3)));
    for (let i = 0; i < n; i++) {
      const y0 = y + i * ef;
      b.box(M.ceramic(a), wi, ef * 0.42, wi, 0, y0, 0, 0, 0.05);
      b.box(M.deep(), wi * 0.94, ef * 0.5, wi * 0.94, 0, y0 + ef * 0.42, 0, 0, 0.02);
      for (const [dx, dz] of [[1, 0], [0, 1], [0, -1]]) {
        b.slab(M.light(a, 0.7), dx ? 0.03 : wi * 0.8, 0.035, dx ? wi * 0.8 : 0.03, dx * (wi * 0.47 + 0.015), y0 + ef * 0.44, dz * (wi * 0.47 + 0.015));
        for (let k = 0; k < lames; k++) { const u = -wi * 0.4 + (wi * 0.8 * (k + 0.5)) / lames; b.slab(M.ceramic(a), dx ? 0.1 : 0.06, ef * 0.5, dx ? 0.06 : 0.1, dx ? wi * 0.47 + 0.04 : u, y0 + ef * 0.42, dz ? dz * (wi * 0.47 + 0.04) : u); }
      }
      b.box(M.ceramic(a), wi * 0.98, ef * 0.08, wi * 0.98, 0, y0 + ef * 0.92, 0, 0, 0.02);
    }
    y += fh;
    b.box(M.ceramic(a), w * 1.04, 0.16, w * 1.04, 0, y, 0, 0, 0.05); // corniche de gradin
    b.slab(M.light(a, 0.9), w * 1.0, 0.04, 0.04, 0, y + 0.06, w * 0.52 + 0.01);
    y += 0.16;
    if (g < gradins - 1) { roofModules(b, M, r, Math.round(c * 5), w * 0.95, w * 0.2, y, a); w *= 0.74; }
  }
  // couronne technique
  b.box(M.dark(), w * 0.8, 0.22, w * 0.8, 0, y, 0, 0, 0.04);
  b.box(M.ceramic(a), w * 0.62, 0.3, w * 0.62, 0, y + 0.22, 0, 0, 0.06);
  roofModules(b, M, r, 1 + Math.round(c * 6), w * 0.6, w * 0.6, y + 0.52, a);
  if (c > 0.6) { b.cyl(M.metal(), 0.04, 0.06, 1.4 + c, w * 0.3, y + 0.52, -w * 0.3, 8); b.sphere(M.light(a, 1.4), 0.07, w * 0.3, y + 1.95 + c, -w * 0.3); }
  if ((e.features.externalCalls || 0) > 0) { // parabole : appels vers l'extérieur
    b.cyl(M.metal(), 0.05, 0.05, 0.8, -w * 0.2, y + 0.52, w * 0.2, 8);
    b.add(M.smooth(), new THREE.SphereGeometry(0.45, 20, 8, 0, Math.PI * 2, 0, 1.0), -w * 0.2, y + 1.65, w * 0.2, Math.PI * 0.75, 0, 0);
  }
  return y;
}

// Fonctions : baie de serveurs, une lame par paquet de fonctions, grille et filet lumineux en façade.
function rack(b, M, e, s, r) {
  const a = ACCENT[e.kind], c = e.complexity;
  const k = 2 + Math.min(5, Math.round((e.features.functions || 4) / 5)), sw = s / k, h = 2.4 + Math.sqrt(e.lines) * 0.2;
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
  b.box(M.deep(), s * 0.62, 0.06, s * 0.62, 0, h, 0, 0, 0.03);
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

// Table : cuve de verre sur socle, colonne lumineuse dont la hauteur suit le nombre de lignes.
function tank(b, M, e, s, r) {
  const a = ACCENT.table, R = s * 0.4, H = 2 + (e.features.columns || 8) * 0.17;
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

// Front (page, composant, style) : pavillon lisse à verrière ; un composant chargé se couvre de modules.
// Variante : pavillon hexagonal à coupole basse et anneau lumineux.
function pavilionHex(b, M, e, s, r) {
  const a = ACCENT[e.kind], c = e.complexity, R = s * 0.5, h = 1.1 + c * 2;
  b.cyl(M.ceramic(a), R * 1.08, R * 1.12, 0.2, 0, 0, 0, 6);
  b.cyl(M.ceramic(a), R, R, h * 0.6, 0, 0.2, 0, 6);
  b.cyl(M.deep(), R * 0.94, R * 0.94, h * 0.12, 0, 0.2 + h * 0.6, 0, 6);
  b.ring(M.light(a, 0.9), R * 0.95, 0.035, 0, 0.2 + h * 0.66, 0, 6);
  b.cyl(M.ceramic(a), R * 0.92, R * 0.8, h * 0.28, 0, 0.2 + h * 0.72, 0, 6);
  b.sphere(M.glass(), R * 0.55, 0, 0.2 + h, 0, true);
  b.sphere(M.light(a, 0.8), R * 0.12, 0, 0.2 + h + R * 0.15, 0);
  for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2 + Math.PI / 6; if (r() < 0.3 + c * 0.5) b.box(M.ceramic(a), 0.3, h * 0.4, 0.5, Math.cos(t) * R * 0.95, 0.2, -Math.sin(t) * R * 0.95, t, 0.04); }
}

function pavilion(b, M, e, s, r) {
  if (e.kind === 'component' && r() < 0.4) return pavilionHex(b, M, e, s, r);
  const a = ACCENT[e.kind], c = e.complexity, w = s, d = s * 0.82;
  const h = (e.kind === 'style' ? 0.9 : 1.3) + c * 2.4 + (e.kind === 'page' ? 1.2 : 0);
  const h1 = h * 0.58, hb = Math.max(0.12, h * 0.1), h2 = h - h1 - hb;
  b.box(M.ceramic(a), w * 1.06, 0.18, d * 1.06, 0, 0, 0, 0, 0.06);
  b.box(M.ceramic(a), w, h1, d, 0, 0.18, 0, 0, Math.min(0.16, w * 0.05));
  b.box(M.deep(), w * 0.93, hb, d * 0.93, 0, 0.18 + h1, 0, 0, 0.03);
  b.slab(M.light(a, 0.8), 0.03, hb * 0.35, d * 0.7, w * 0.465 + 0.01, 0.18 + h1 + hb * 0.32, 0);
  b.slab(M.light(a, 0.8), w * 0.7, hb * 0.35, 0.03, 0, 0.18 + h1 + hb * 0.32, d * 0.465 + 0.01);
  b.box(M.ceramic(a), w * 0.88, h2, d * 0.86, 0, 0.18 + h1 + hb, 0, 0, Math.min(0.2, w * 0.06));
  const top = 0.18 + h;
  b.slab(M.light(a, 0.7), w * 0.56, 0.04, d * 0.46, 0, top - 0.05, 0);
  b.box(M.glass(), w * 0.62, 0.16, d * 0.52, 0, top - 0.04, 0, 0, 0.05);
  const ailettes = Math.min(9, 2 + Math.round((e.features.events || 0) / 3));
  for (let i = 0; i < ailettes; i++) b.box(M.ceramic(a), 0.14, h1 * 0.78, 0.07, w / 2 + 0.06, 0.28, -d * 0.4 + (d * 0.8 * (i + 0.5)) / ailettes, 0, 0.02);
  if (e.kind === 'page') { b.ring(M.ceramic(a), w * 0.28, 0.1, 0, top + 0.15, 0, 40); b.ring(M.light(a), w * 0.2, 0.04, 0, top + 0.15, 0, 40); }
  const n = Math.round(c * 9);
  roofModules(b, M, r, Math.ceil(n * 0.6), w * 0.8, d * 0.3, top, a);
  facadeModules(b, M, r, Math.floor(n * 0.6), w * 0.88, d * 0.86, 0.3 + h1 + hb, top - 0.1);
  if ((e.features.fetch || 0) > 3) { b.cyl(M.metal(), 0.04, 0.04, 0.9, -w * 0.32, top, d * 0.28, 8); b.sphere(M.light(a, 1.3), 0.08, -w * 0.32, top + 0.95, d * 0.28); }
}

// Interface : rotonde centrale à anneaux concentriques, gorges lumineuses, cœur incandescent.
// Substrat : composants de carte-mère posés dans les vides des plaques (condensateurs, petites
// puces à broches, grilles, bouches rondes). Ils ne représentent aucun fichier : c'est le décor qui
// donne la densité de la carte, tiré au sort de façon stable (graine = quartier).
export function substrate(b, M, x, y, z, t, r, k = 1) {
  const kind = r(), s = (0.45 + r() * 0.55) * k;
  if (kind < 0.3) { // condensateurs
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) { b.cyl(M.ceramic(), s * 0.22, s * 0.22, s * (0.5 + r() * 0.5), x + (i - (n - 1) / 2) * s * 0.55 * Math.sin(t), y, z + (i - (n - 1) / 2) * s * 0.55 * Math.cos(t), 16); }
  } else if (kind < 0.55) { // petite puce à broches
    b.box(M.dark(), s, s * 0.22, s * 0.7, x, y, z, t, 0.03);
    for (let i = 0; i < 4; i++) { const u = -s * 0.36 + (s * 0.72 * i) / 3; for (const sg of [1, -1]) b.slab(M.metal(), 0.06, 0.05, 0.14, x + Math.cos(t) * u + Math.sin(t) * sg * s * 0.42, y, z - Math.sin(t) * u + Math.cos(t) * sg * s * 0.42, t); }
  } else if (kind < 0.8) { // caisson à grille
    const h = s * (0.2 + r() * 0.35);
    b.box(M.ceramic(), s * 1.2, h, s * 0.8, x, y, z, t, 0.04);
    b.slab(M.deep(), s * 0.8, 0.02, s * 0.5, x, y + h, z, t);
  } else { // bouche ronde
    b.cyl(M.ceramic(), s * 0.42, s * 0.48, s * 0.18, x, y, z, 20);
    b.cyl(M.deep(), s * 0.3, s * 0.3, 0.02, x, y + s * 0.18, z, 20);
  }
}

export function buildCore(M, e, R) {
  const b = new Builder(), r = seeded(e.id), a = ACCENT.entry, c = e.complexity;
  const n = 4 + Math.round(c * 2);
  const pts = [[0, 0.8]], anneaux = [];
  for (let k = 0; k < n; k++) {
    const ri = R * (0.24 + (0.74 * k) / n), ro = R * (0.24 + (0.74 * (k + 1)) / n) - R * 0.04;
    const hk = 2.9 - k * (1.7 / n) + [0, 0.35, -0.1, 0.5, 0.15, 0.25][k % 6];
    pts.push([ri, 0.8], [ri, hk - 0.3], [ri + 0.2, hk], [ro - 0.08, hk], [ro, hk - 0.12], [ro, 0.8]);
    anneaux.push([ri, ro, hk, k]);
  }
  pts.push([R, 0.8], [R, 0.5], [R * 1.02, 0.42], [R * 1.05, 0.42], [R * 1.05, 0], [0, 0]);
  b.lathe(M.ceramic(a, 2), pts, 0, 0, 0, 160);
  // Gorges : lumière continue sur les anneaux pairs, pointillée sur les impairs.
  for (const [ri, , , k] of anneaux) {
    if (k % 2 === 0) b.ring(M.light(a, 1.0), ri - R * 0.02, 0.06, 0, 0.9, 0, 160);
    else for (let i = 0; i < 36; i++) { const t = (i / 36) * Math.PI * 2; b.slab(M.light(a, 0.9), 0.12, 0.05, 0.4, Math.cos(t) * (ri - R * 0.02), 0.85, -Math.sin(t) * (ri - R * 0.02), t); }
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
        if (i % 3 !== 2) { b.box(M.deep(), L * 0.5, 0.06, 0.9, c2 * rm, hk, s2 * rm, t2, 0.02); b.slab(M.light(a, 0.6), L * 0.4, 0.04, 0.7, c2 * rm, hk + 0.05, s2 * rm, t2); b.box(M.glass(), L * 0.5, 0.35, 0.9, c2 * rm, hk + 0.06, s2 * rm, t2, 0.06); }
      } else if (style === 1) { // grilles d'aération
        b.slab(M.deep(), L * 0.6, 0.02, 0.9, c2 * rm, hk, s2 * rm, t2);
        for (let q = 0; q < 4; q++) b.slab(M.dark(), L * 0.6, 0.06, 0.08, c2 * rm + Math.sin(t2) * (q - 1.5) * 0.2, hk, s2 * rm + Math.cos(t2) * (q - 1.5) * 0.2, t2);
      } else if (style === 2) { // machinerie : carters ronds et tuyaux
        if (r() < 0.7) { const rr = Math.min(L * 0.3, 0.55); b.cyl(M.ceramic(a, 2), rr, rr * 1.1, 0.35, c2 * rm, hk, s2 * rm, 18); b.cyl(M.deep(), rr * 0.7, rr * 0.7, 0.03, c2 * rm, hk + 0.35, s2 * rm, 18); }
        if (r() < 0.5) b.cyl(M.metal(), 0.07, 0.07, L * 0.8, c2 * rm, hk + 0.08, s2 * rm, 8, 0, Math.PI / 2);
      } else if (r() < 0.55) { // panneaux en relief à voyant
        const sz = Math.min(L * 0.6, 0.5 + r() * 0.6);
        b.box(M.ceramic(a, 3), sz, 0.18 + r() * 0.4, sz * 0.7, c2 * rm, hk, s2 * rm, t2, 0.05);
      }
      if (i % 4 === 0) b.slab(M.light(a, 0.7), 0.05, 0.22, 0.32, ct * (ro + 0.01), Math.max(0.85, hk - 0.6), st * (ro + 0.01), t);
    }
  }
  // Quatre bras radiaux décalés : passerelles couvertes avec tuyauterie et balises.
  const t0 = r() * Math.PI;
  for (let i = 0; i < 4; i++) {
    const t = t0 + i * (Math.PI / 2) + (r() - 0.5) * 0.3, L = R * 0.8, rm = R * 0.24 + L / 2, ct = Math.cos(t), st = -Math.sin(t), y = 3.1 + (i % 2) * 0.35;
    b.box(M.ceramic(a, 2), L, 0.45, 0.9, ct * rm, y, st * rm, t, 0.12);
    b.slab(M.light(a, 0.35), L * 0.9, 0.03, 0.06, ct * rm, y + 0.45, st * rm, t);
    b.add(M.metal(), new THREE.CylinderGeometry(0.1, 0.1, L, 10), ct * rm - Math.sin(t) * 0.55, y + 0.25, st * rm - Math.cos(t) * 0.55, 0, t, Math.PI / 2);
    for (let q = 0; q < 3; q++) { const u = R * 0.35 + q * (L / 3); b.box(M.ceramic(a, 1), 0.35, y - 0.8, 0.35, ct * u, 0.8, st * u, t, 0.06); }
    b.box(M.dark(), 0.7, 0.5, 0.7, ct * (R * 0.96), y - 0.2, st * (R * 0.96), t, 0.08);
    b.sphere(M.light(a, 1.3), 0.12, ct * (R * 0.96), y + 0.45, st * (R * 0.96));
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
  b.cyl(M.deep(), R * 0.23, R * 0.23, 0.1, 0, 0.8, 0, 48);
  b.cyl(M.metal(), R * 0.06, R * 0.11, 0.6, 0, 0.9, 0, 24);
  b.sphere(M.light(a, 0.9), R * 0.05, 0, 1.75, 0);
  b.sphere(M.glass(), R * 0.21, 0, 0.9, 0, true);
  b.cyl(M.ceramic(a, 2), 0.25, 0.35, 0.4, 0, 0.9 + R * 0.21, 0, 16);
  b.cyl(M.metal(), 0.05, 0.12, 2.2 + c * 2, 0, 1.3 + R * 0.21, 0, 10);
  b.sphere(M.light(a, 1.5), 0.12, 0, 3.5 + c * 2 + R * 0.21, 0);
  const groupe = b.build(e);
  const rotors = [];
  for (const [rad, ax, v] of [[R * 0.15, 'x', 0.6], [R * 0.12, 'z', -0.9], [R * 0.17, 'y', 0.25]]) {
    const g = new Builder();
    g.add(M.metal(), new THREE.TorusGeometry(rad, 0.06, 8, 64), 0, 0, 0, Math.PI / 2, 0, 0);
    g.add(M.light(a, 0.7), new THREE.TorusGeometry(rad, 0.02, 6, 64), 0, 0.07, 0, Math.PI / 2, 0, 0);
    const o = g.build(e); o.position.set(0, 1.75, 0); groupe.add(o); rotors.push({ obj: o, ax, v });
  }
  groupe.userData.rotors = rotors;
  return groupe;
}

const PAR_GENRE = { class: tower, routes: domeStation, functions: rack, model: chip, test: turbine, table: tank, page: pavilion, component: pavilion, style: pavilion };

export function buildElement(M, e, size) {
  const b = new Builder(), r = seeded(e.id);
  // La coque de chaque bâtiment prend la texture de son niveau de complexité.
  const niveau = niveauDe(e.complexity), Me = { ...M, ceramic: (t) => M.ceramic(t, t ? niveau : 1) };
  (PAR_GENRE[e.kind] || tower)(b, Me, e, size, r);
  return b.build(e);
}
