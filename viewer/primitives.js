// Boîte à outils des constructions de la ville : tirage déterministe, primitives (blocs biseautés,
// pavés, cylindres, profils de révolution, tores, sphères) et accumulation par matière.
// Sert aux bâtiments (kit.js), au décor (city.js) et aux annexes (annexes.js). Tout ce qui est
// construit ici suit la même règle : un tirage déterministe (graine = identifiant) redonne toujours
// les mêmes objets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { mergeGeometries };

export function seeded(str) {
  let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  let s = h >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Coordonnées de texture « boîte » en unités du monde : les joints gardent la même taille sur un
// petit pavillon et sur une tour, au lieu d'être étirés face par face.
// parFace : géométrie non indexée, la projection est choisie par triangle (normale de la face).
const _fa = new THREE.Vector3(), _fb = new THREE.Vector3(), _fc = new THREE.Vector3();
export function boxUV(geo, tile = 9, parFace = false) {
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

// Bloc biseauté centré sur l'origine, au bit près celui de RoundedBoxGeometry (2 segments) suivi de boxUV.
// Ses normales ne dépendent pas des cotes : elles sont calculées une fois, sur un cube de référence, et
// chaque bloc ne fait qu'écarter les huit coins. RoundedBoxGeometry les recalculait à chaque bloc, avec des
// coordonnées de texture aussitôt remplacées : 1,4 s sur les 4,7 s d'une ville de 2 451 éléments (24/12/2026).
let _cube = null;
function cubeDeReference() {
  const pas = 5, demi = 0.5 / pas, { array } = new THREE.BoxGeometry(1, 1, 1, pas, pas, pas).toNonIndexed().attributes.position;
  const coins = new Int8Array(array.length), normales = new Float64Array(array.length), v = new THREE.Vector3();
  for (let i = 0; i < array.length; i += 3) {
    v.fromArray(array, i);
    for (let a = 0; a < 3; a++) coins[i + a] = Math.sign(array[i + a]);
    v.set(v.x - coins[i] * demi, v.y - coins[i + 1] * demi, v.z - coins[i + 2] * demi).normalize().toArray(normales, i);
  }
  return { coins, normales, normales32: new Float32Array(normales) };
}
export function blocBiseaute(w, h, d, rayon) {
  const { coins, normales, normales32 } = (_cube ??= cubeDeReference());
  const r = Math.min(w / 2, h / 2, d / 2, rayon), x = w / 2 - r, y = h / 2 - r, z = d / 2 - r;
  const p = new Float32Array(coins.length);
  for (let i = 0; i < p.length; i += 3) {
    p[i] = x * coins[i] + normales[i] * r; p[i + 1] = y * coins[i + 1] + normales[i + 1] * r; p[i + 2] = z * coins[i + 2] + normales[i + 2] * r;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normales32.slice(), 3));
  return boxUV(g);
}

// Tubes le long d'une même courbe à plat (y constant), au bit près ceux de TubeGeometry : `sortes` donne le
// rayon, le nombre de pans et la hauteur ajoutée de chacun. La courbe n'est parcourue qu'une fois pour tous.
export function tubesAPlat(courbe, seg, sortes) {
  const { normals, binormals } = courbe.computeFrenetFrames(seg, false);
  const points = Array.from({ length: seg + 1 }, (_, i) => courbe.getPointAt(i / seg)), v = new THREE.Vector3();
  return sortes.map(({ rayon, pans, dy = 0 }) => {
    const n = (seg + 1) * (pans + 1), p = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), index = new Uint32Array(seg * pans * 6);
    const tour = Array.from({ length: pans + 1 }, (_, j) => { const a = j / pans * Math.PI * 2; return [Math.sin(a), -Math.cos(a)]; });
    let k = 0, f = 0;
    for (let i = 0; i <= seg; i++) for (let j = 0; j <= pans; j++, k++) {
      const P = points[i], N = normals[i], B = binormals[i], [s, c] = tour[j];
      v.set(c * N.x + s * B.x, c * N.y + s * B.y, c * N.z + s * B.z).normalize().toArray(nor, k * 3);
      p[k * 3] = P.x + rayon * v.x; p[k * 3 + 1] = P.y + dy + rayon * v.y; p[k * 3 + 2] = P.z + rayon * v.z;
      uv[k * 2] = i / seg; uv[k * 2 + 1] = j / pans;
      if (i === seg || j === pans) continue;
      const b = k + pans + 1;
      index[f++] = k; index[f++] = b; index[f++] = k + 1; index[f++] = b; index[f++] = b + 1; index[f++] = k + 1;
    }
    const g = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(index, 1));
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  });
}

// Normales de face : lissées sur le profil, elles s'interpolaient en dents de scie sur les
// grands disques plats (triangles en éventail jusqu'au centre).
// Le profil doit tourner dans le sens trigonométrique (r, y) pour que les faces regardent dehors ;
// un profil parcouru à l'envers est retourné (sinon on voit l'intérieur, et le fond se bat avec le sol).
export function profilGeo(pts, seg = 48) {
  let aire = 0; for (let i = 0; i < pts.length; i++) { const [r0, y0] = pts[i], [r1, y1] = pts[(i + 1) % pts.length]; aire += r0 * y1 - r1 * y0; }
  if (aire < 0) pts = [...pts].reverse();
  const g = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg).toNonIndexed(); g.computeVertexNormals();
  return boxUV(g, 9, true);
}

// Copie non indexée de `geo`, transformée par `m` (rotation, échelle et position), réduite à la position, la
// normale et la texture. Même résultat que toNonIndexed puis applyMatrix4, en un seul passage.
const _n3 = new THREE.Matrix3();
export function deplier(geo, m) {
  const { position, normal, uv } = geo.attributes, idx = geo.index?.array, total = idx ? idx.length : position.count;
  const g = new THREE.BufferGeometry(), e = m.elements, k = _n3.getNormalMatrix(m).elements;
  const p = position.array, p2 = new Float32Array(total * 3), n = normal.array, n2 = new Float32Array(total * 3);
  for (let i = 0, o = 0; i < total; i++, o += 3) {
    const s = (idx ? idx[i] : i) * 3;
    let x = p[s], y = p[s + 1], z = p[s + 2];
    p2[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; p2[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p2[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    x = n[s]; y = n[s + 1]; z = n[s + 2];
    const a = k[0] * x + k[3] * y + k[6] * z, b = k[1] * x + k[4] * y + k[7] * z, c = k[2] * x + k[5] * y + k[8] * z, inv = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
    n2[o] = a * inv; n2[o + 1] = b * inv; n2[o + 2] = c * inv;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p2, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n2, 3));
  if (uv) {
    const t = uv.array, t2 = new Float32Array(total * 2);
    for (let i = 0; i < total; i++) { const s = (idx ? idx[i] : i) * 2; t2[i * 2] = t[s]; t2[i * 2 + 1] = t[s + 1]; }
    g.setAttribute('uv', new THREE.BufferAttribute(t2, 2));
  }
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

// Accumule des géométries par matière, puis les fusionne : un bâtiment = quelques maillages.
// `k` (facultatif, dans add et poser) : échelle de la primitive, autour du point posé.
// `origine` : décalage ajouté à tout ce qui suit (un bâtiment monté sur son socle).
export class Builder {
  constructor() { this.parts = new Map(); this.decalage = null; }
  origine(x, y, z) { this.decalage = [x, y, z]; return this; }
  poser(mat, geo, x = 0, y = 0, z = 0, q = _q, k = 1) {
    if (this.decalage) { x += this.decalage[0]; y += this.decalage[1]; z += this.decalage[2]; }
    _p.set(x, y, z); _m.compose(_p, q, _s.setScalar(k));
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(deplier(geo, _m));
    return this;
  }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, k = 1) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e);
    return this.poser(mat, geo, x, y, z, _q, k);
  }
  // Bloc biseauté posé sur y (y = base du bloc).
  box(mat, w, h, d, x, y, z, ry = 0, bevel = 0.12) {
    const r = Math.max(0.005, Math.min(bevel, w / 2.2, h / 2.2, d / 2.2));
    return this.add(mat, blocBiseaute(w, h, d, r), x, y + h / 2, z, 0, ry, 0);
  }
  // Pavé net (lumières, fentes) : moins de sommets qu'un bloc biseauté.
  slab(mat, w, h, d, x, y, z, ry = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, 0, ry, 0); }
  cyl(mat, rt, rb, h, x, y, z, seg = 28, rx = 0, rz = 0) { return this.add(mat, boxUV(new THREE.CylinderGeometry(rt, rb, h, seg)), x, y + h / 2, z, rx, 0, rz); }
  lathe(mat, pts, x, y, z, seg = 48) { return this.add(mat, profilGeo(pts, seg), x, y, z); }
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

// Primitives d'un petit objet (annexe), posées par un jeu de transformations : position, tour
// autour de la verticale, échelle. Chaque sorte est construite une fois à l'origine (construireKit,
// annexes.js) : la ville la pose en instances, sur les toits comme dans les cours.
// Les cotes passées aux méthodes sont celles de l'objet à l'échelle 1, dans son propre repère.
const AXE_Y = new THREE.Vector3(0, 1, 0), _qt = new THREE.Quaternion(), _ql = new THREE.Quaternion();
export class Pose {
  constructor(b, { x = 0, y = 0, z = 0, ry = 0, k = 1 } = {}) { this.b = b; this.x = x; this.y = y; this.z = z; this.ry = ry; this.k = k; }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    _qt.setFromAxisAngle(AXE_Y, this.ry).multiply(_ql.setFromEuler(_e.set(rx, ry, rz)));
    return this.b.poser(mat, geo, this.x + x * this.k, this.y + y * this.k, this.z + z * this.k, _qt, this.k);
  }
  // Bloc biseauté posé sur y (y = base du bloc).
  box(mat, w, h, d, x, y, z, ry = 0, bevel = 0.03) {
    return this.add(mat, blocBiseaute(w, h, d, Math.max(0.004, Math.min(bevel, w / 2.2, h / 2.2, d / 2.2))), x, y + h / 2, z, 0, ry, 0);
  }
  slab(mat, w, h, d, x, y, z, ry = 0) { return this.add(mat, boxUV(new THREE.BoxGeometry(w, h, d)), x, y + h / 2, z, 0, ry, 0); }
  // Cylindre debout : y = base.
  cyl(mat, rt, rb, h, x, y, z, seg = 16) { return this.add(mat, boxUV(new THREE.CylinderGeometry(rt, rb, h, seg)), x, y + h / 2, z); }
  // Tube couché le long de x ou de z : (x, y, z) = centre.
  tube(mat, r, L, x, y, z, axe = 'x', seg = 12) {
    return this.add(mat, boxUV(new THREE.CylinderGeometry(r, r, L, seg)), x, y, z, axe === 'z' ? Math.PI / 2 : 0, 0, axe === 'x' ? Math.PI / 2 : 0);
  }
  lathe(mat, pts, x, y, z, seg = 32) { return this.add(mat, profilGeo(pts, seg), x, y, z); }
  // Anneau horizontal autour de (x, y, z).
  ring(mat, R, tube, x, y, z, seg = 20) { return this.add(mat, new THREE.TorusGeometry(R, tube, 6, seg), x, y, z, Math.PI / 2, 0, 0); }
  sphere(mat, r, x, y, z, half = false) { return this.add(mat, new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI), x, y, z); }
}
