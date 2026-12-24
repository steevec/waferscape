// Assemble la ville : disque de silicium (le « wafer »), plaques des quartiers, boulevards
// circulaires à gorge lumineuse entre les couches, avenues entre les modules, bâtiments, et bus de
// données entre les éléments liés.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { Builder, buildCore, buildElement, substrate, seeded } from './kit.js';
import { creerPoseur } from './annexes.js';
import { boxUV } from './primitives.js';
import { LINK_COLOR } from './materials.js';
import { layoutRadial } from './layout.js';
import { liensDessines } from './plafond.js';

// Plaque en secteur d'anneau [Ra, Rb] × [t0, t1], rognée de la demi-largeur d'avenue de chaque côté.
function sectorPlate(Ra, Rb, t0, t1, marge, h) {
  const s = new THREE.Shape(); const N = Math.max(8, Math.ceil((t1 - t0) * 40));
  const a0 = (r) => t0 + marge / r, a1 = (r) => t1 - marge / r;
  for (let i = 0; i <= N; i++) { const t = a0(Rb) + ((a1(Rb) - a0(Rb)) * i) / N; const x = Rb * Math.cos(t), y = Rb * Math.sin(t); if (i) s.lineTo(x, y); else s.moveTo(x, y); }
  for (let i = N; i >= 0; i--) { const t = a0(Ra) + ((a1(Ra) - a0(Ra)) * i) / N; s.lineTo(Ra * Math.cos(t), Ra * Math.sin(t)); }
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.18, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); // (x, y) du plan -> (x, −z) du sol, extrusion vers le haut
  return g;
}

// Composants passifs, sans voyant ni cible de sélection. Une géométrie par matière
// et par sorte suffit pour tout le disque. Chaque pièce tient dans un rayon de 1,6.
const SORTES = 5;
function composants(M, ville, poses) {
  const kits = Array.from({ length: SORTES }, () => new Builder());
  const [condensateurs, puce, radiateur, memoire, blocs] = kits;
  for (const z of [-0.66, 0.66]) {
    condensateurs.cyl(M.gunmetal(), 0.63, 0.63, 0.22, 0, 0, z, 20);
    condensateurs.cyl(M.metal(), 0.58, 0.58, 1.33, 0, 0.22, z, 20);
    condensateurs.cyl(M.metal(), 0.5, 0.5, 0.12, 0, 1.55, z, 20);
    condensateurs.slab(M.gunmetal(), 0.76, 0.02, 0.08, 0, 1.67, z);
  }
  puce.box(M.dark(), 2.2, 0.68, 1.6, 0, 0, 0);
  for (const z of [-0.95, 0.95]) for (let i = -2; i <= 2; i++) puce.slab(M.metal(), 0.18, 0.16, 0.42, i * 0.45, 0, z);
  radiateur.slab(M.gunmetal(), 2.3, 0.25, 2, 0, 0, 0);
  for (let i = -3; i <= 3; i++) radiateur.slab(M.metal(), 2.2, 0.86, 0.14, 0, 0.25, i * 0.3);
  memoire.slab(M.gunmetal(), 2.4, 0.2, 2, 0, 0, 0);
  for (let i = -2; i <= 2; i++) { memoire.slab(M.dark(), 2, 0.5, 0.3, 0, 0.2, i * 0.38); memoire.slab(M.light('#2fa2ff', 0.55), 1.6, 0.03, 0.17, 0, 0.7, i * 0.38); }
  for (let i = -1; i <= 1; i++) for (const z of [-0.5, 0.5]) { blocs.box(M.dark(), 0.66, 0.85, 0.86, i * 0.76, 0, z); blocs.slab(M.light('#ffb75a', 0.7), 0.3, 0.07, 0.02, i * 0.76, 0.16, z * 1.88); }
  kits.forEach((kit, i) => {
    if (!poses[i].length) return;
    for (const piece of kit.build(null).children) {
      const mesh = new THREE.InstancedMesh(piece.geometry, piece.material, poses[i].length);
      poses[i].forEach((matrice, j) => mesh.setMatrixAt(j, matrice));
      mesh.castShadow = mesh.receiveShadow = true;
      ville.add(mesh);
    }
  });
}

// Centre d'un projet sans interface : un socle éteint à la place du processeur. Une tranche de silicium
// gravée de puces plates, sans lumière vive ni relief de bâtiment, et hors des cibles de sélection :
// elle dit « pas de page d'entrée » sans inventer d'élément. Jusqu'au 23/12/2026, c'était un trou noir.
function socleEteint(sol, M, R) {
  const plateau = R - 0.9, haut = 0.5;
  sol.lathe(M.gunmetal(), [[plateau, 0], [plateau, haut], [plateau + 0.2, haut + 0.14], [R - 0.2, haut + 0.14], [R, haut], [R, 0]], 0, 0, 0, 120);
  const disque = new THREE.CylinderGeometry(plateau, plateau, haut, 120);
  sol.add(M.circuit(), boxUV(disque.translate(0, haut / 2, 0), 1)); // gravure à l'échelle des plaques
  // Le pas suit le rayon : le nombre de puces reste borné sur un grand centre.
  const pas = Math.max(1.25, R / 8), cote = pas * 0.84, n = Math.ceil(R / pas);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const x = i * pas, z = j * pas;
    if (Math.hypot(Math.abs(x) + cote / 2, Math.abs(z) + cote / 2) > plateau - 0.4) continue;
    sol.slab(M.metal(), cote, 0.06, cote, x, haut, z);
    sol.slab(M.gunmetal(), cote * 0.86, 0.03, cote * 0.86, x, haut + 0.06, z);
    sol.slab(M.deep(), cote * 0.4, 0.03, cote * 0.4, x + ((i + j) % 2 ? 1 : -1) * cote * 0.16, haut + 0.09, z);
  }
}

export function buildCity(model, M) {
  const L = layoutRadial(model);
  const city = new THREE.Group(); const pickables = [];
  const ground = new Builder();
  const Rw = L.Rmax + 6;
  // Les deux rangées du rempart comptent des dépendances statiques, jamais du trafic.
  const modules = new Map((model.elements || []).map(e => [e.id, e.module]));
  const counts = new Map(L.sectors.map(s => [s.module, [0, 0]]));
  for (const link of model.links || []) {
    const from = modules.get(link.from), to = modules.get(link.to);
    if (from === to || !counts.has(from) || !counts.has(to)) continue;
    const n = Number.isFinite(link.n) && link.n > 0 ? link.n : 1; // lien regroupé : il en porte n
    counts.get(from)[1] += n;
    counts.get(to)[0] += n;
  }

  // Le wafer : disque biseauté, méplat d'orientation, couronne de broches comme une carte-mère.
  ground.lathe(M.gunmetal(), [[0, -1.4], [Rw, -1.4], [Rw, 0], [0, 0]], 0, 0, 0, 180);
  // Rempart : couronne épaisse de blocs blancs, inégaux en longueur, en hauteur et en avancée, percés
  // de fentes bleues ou ambrées ; des travées de grille sombre les séparent. C'est le bord de la carte.
  const rRem = Rw + 0.9, bord = rRem + 1.9, tirage = seeded('rempart');
  ground.lathe(M.gunmetal(), [[0, -3.2], [Rw, -3.2], [bord + 0.3, -2.6], [bord + 0.3, -1.0], [0, -1.0]], 0, 0, 0, 200);
  ground.ring(M.metal(), bord + 0.28, 0.11, 0, -2.45, 0, 200);
  const longueurs = [];
  for (let reste = 2 * Math.PI * rRem; reste > 0;) { const l = 8 + tirage() * 12; longueurs.push(l); reste -= l; }
  const tour = longueurs.reduce((x, l) => x + l, 0);
  let t0 = 0;
  longueurs.forEach((l, i) => {
    const t1 = t0 + (l / tour) * Math.PI * 2, t = (t0 + t1) / 2, ct = Math.cos(t), st = -Math.sin(t), lg = (t1 - t0) * rRem;
    const haut = 1.5 + tirage() * 1.1, avance = 2.2 + tirage() * 1.6, joint = 0.12 / rRem;
    const poser = (mat, w, h, d, r, y, u) => ground.slab(mat, w, h, d, ct * r - Math.sin(t) * -u, y, st * r + Math.cos(t) * u, t);
    if (i % 4 === 3) { // travée technique, plus basse
      ground.add(M.gunmetal(), sectorPlate(Rw - 2, bord - 0.5, t0, t1, 0, 2), 0, -1, 0);
      for (let q = 0; q < 6; q++) poser(M.dark(), 0.16, 0.12, lg * 0.8, Rw - 1.5 + q * 0.7, 1.1, 0);
      poser(M.light('#ff942e', 1.1), 0.08, 0.3, lg * 0.6, bord - 0.45, 0.1, 0);
    } else {
      // Muraille, puis dalle de couverture qui déborde vers la ville.
      ground.add(M.rempart(), sectorPlate(Rw - 0.4, bord, t0 + joint, t1 - joint, 0, haut + 0.3), 0, -1, 0);
      ground.add(M.deep(), sectorPlate(Rw - 0.2, bord - 0.2, t0, t1, 0, haut + 0.55), 0, -1, 0);
      ground.add(M.rempart(), sectorPlate(Rw - avance, bord + 0.12, t0 + joint, t1 - joint, 0, 0.34), 0, haut - 0.46, 0);
      for (const u of [-0.42, 0.42]) for (const r of [Rw - avance + 0.5, bord - 0.4]) ground.cyl(M.dark(), 0.17, 0.17, 0.06, ct * r + Math.sin(t) * lg * u, haut, st * r + Math.cos(t) * lg * u, 12);
      if (i % 2) { poser(M.deep(), 1.1, 0.03, lg * 0.36, rRem + 0.3, haut, 0); for (let q = 0; q < 4; q++) poser(M.dark(), 0.12, 0.07, lg * 0.34, rRem - 0.05 + q * 0.24, haut, 0); }
      poser(M.deep(), 0.12, 0.95, lg * 0.62, bord + 0.02, -0.6, 0);
      for (let q = 0; q < 12; q++) poser(M.dark(), 0.1, 0.4, 0.08, bord + 0.07, -0.1, lg * 0.58 * ((q + 0.5) / 12 - 0.5));
      poser(M.light(i % 4 === 1 ? '#ff942e' : '#279fff', 1.5), 0.08, 0.32, lg * 0.56, bord + 0.1, -0.48, 0);
    }
    t0 = t1;
  });

  // Peignes lumineux au bord de chaque secteur.
  for (const s of L.sectors) {
    const mid = (s.t0 + s.t1) / 2;
    const pitch = Math.min(1.15, (s.t1 - s.t0) * rRem / 18);
    for (const [row, count] of counts.get(s.module).entries()) {
      const sign = row ? 1 : -1;
      const lit = M.light(row ? '#ff9c34' : '#39bcff', 0.9);
      for (let i = 0; i < Math.min(8, count); i++) {
        const t = mid + sign * (i + 0.7) * pitch / rRem;
        const x = (Rw - 0.95) * Math.cos(t), z = -(Rw - 0.95) * Math.sin(t);
        const h = 2.5 + Math.min(1.8, count * 0.12);
        ground.box(M.gunmetal(), 2.3, h, pitch * 0.8, x, 0, z, t, 0.08);
        ground.slab(lit, 1.5, 0.06, pitch * 0.38, x, h, z, t);
      }
    }
  }
  // Boulevards : un entre le cœur et le premier anneau, puis entre chaque couche.
  const routes = [L.R0 + L.ROAD / 2, ...L.rings.slice(0, -1).map((g) => g.Rb + L.ROAD / 2), L.Rmax + L.ROAD / 2];
  for (const r of routes) {
    ground.lathe(M.ceramic(null, 0), [[r - 1.5, 0], [r - 1.5, 0.3], [r - 1.25, 0.45], [r - 0.32, 0.45], [r - 0.32, 0.18], [r + 0.32, 0.18], [r + 0.32, 0.45], [r + 1.25, 0.45], [r + 1.5, 0.3], [r + 1.5, 0]], 0, 0, 0, 220);
    ground.ring(M.light(r === routes[0] ? '#4fb8ff' : '#ffb347', r === routes[0] ? 1 : 0.5), r, 0.06, 0, 0.24, 0, 220);
    for (const bord of [-1, 1]) ground.ring(M.gunmetal(), r + bord * 1.15, 0.11, 0, 0.45, 0, 220);
  }
  // Avenues : une à chaque frontière de secteur, anneau par anneau (un module absent d'un anneau y
  // prête son angle à ses voisins, la frontière y est ailleurs). Chaque anneau porte ses frontières
  // d'un boulevard à l'autre ; celles du premier et du dernier filent jusqu'au cœur et au rempart. Les
  // tronçons d'une même frontière qui se suivent ne font qu'une avenue.
  // Conduits : deux rails blancs et un canal lumineux bleu.
  const troncons = new Map();
  L.rings.forEach((g, i) => {
    const r0 = i ? routes[i] : L.R0 + 1, r1 = i === L.rings.length - 1 ? Rw + 0.2 : routes[i + 1];
    for (const sec of g.secteurs) for (const t of [sec.t0, sec.t1]) {
      const a = ((t % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2), cle = Math.round(a * 1e6) % Math.round(Math.PI * 2e6);
      if (!troncons.has(cle)) troncons.set(cle, { t: a, bouts: [] });
      const bouts = troncons.get(cle).bouts;
      if (!bouts.some((b) => b[0] === r0)) bouts.push([r0, r1]);
    }
  });
  const avenues = [];
  for (const { t, bouts } of troncons.values()) {
    bouts.sort((a, b) => a[0] - b[0]);
    for (const b of bouts) { const der = avenues.at(-1); if (der && der.t === t && der.L1 === b[0]) der.L1 = b[1]; else avenues.push({ t, L0: b[0], L1: b[1] }); }
  }
  for (const { t, L0, L1 } of avenues) {
    const len = L1 - L0, mid = (L0 + L1) / 2, ct = Math.cos(t), st = -Math.sin(t), nx = Math.sin(t), nz = Math.cos(t);
    ground.box(M.gunmetal(), len, 0.3, 2.1, ct * mid, 0, st * mid, t, 0.06);
    for (const sg of [1, -1]) ground.box(M.ceramic(null, 0), len, 0.75, 0.72, ct * mid + nx * sg * 0.75, 0, st * mid + nz * sg * 0.75, t, 0.14);
    ground.slab(M.light('#189fff', 1.1), len, 0.09, 0.3, ct * mid, 0.65, st * mid, t);
    for (const r of routes.filter((r) => r >= L0 - 1e-6 && r <= L1 + 1e-6)) for (const sg of [-1, 1]) {
      const x = ct * r + nx * sg, z = st * r + nz * sg;
      ground.box(M.gunmetal(), 3.2, 0.85, 1.3, x, 0, z, t);
      ground.slab(M.light('#ff9c34', 0.95), 1.9, 0.04, 0.22, x, 0.86, z, t);
    }
  }
  if (!L.core) socleEteint(ground, M, L.R0);
  // Plaques des quartiers (une par couche et par module).
  for (const g of L.rings) for (const s of g.secteurs) {
    if (!L.placed.some((p) => p.e.layer === g.layer && p.e.module === s.module)) continue;
    ground.add(M.ceramic(), sectorPlate(g.Ra - 0.6, g.Rb + 0.6, s.t0, s.t1, L.AVENUE / 2 + 0.2, 0.25));
    ground.add(M.gunmetal(), sectorPlate(g.Ra - 0.15, g.Rb + 0.15, s.t0, s.t1, L.AVENUE / 2 + 0.65, 0.3));
    ground.add(M.circuit(), sectorPlate(g.Ra + 0.1, g.Rb - 0.1, s.t0, s.t1, L.AVENUE / 2 + 0.9, 0.34));
  }
  // Substrat : grille polaire de points libres dans chaque plaque, loin des bâtiments et des bords.
  // Le nombre de points croît comme la surface du wafer : au-delà du rayon de la démo (≈ 76), le pas
  // et la taille des composants grandissent avec le rayon pour garder un nombre de pièces à peu près
  // constant. Mesuré le 17/12/2026 sur kanboard (rayon 249) : 3,1 s de substrat avant, la démo 0,5 s.
  const deco = new Builder(), poses = Array.from({ length: SORTES }, () => []), echelle = Math.max(1, L.Rmax / 80), kDeco = Math.sqrt(echelle);
  for (const g of L.rings) for (const s of g.secteurs) {
    const ici = L.placed.filter((p) => p.e.layer === g.layer && p.e.module === s.module); if (!ici.length) continue;
    const r = seeded(g.layer + s.module);
    // Réserver d'abord les pièces moyennes, puis semer dans les interstices.
    const moyens = [];
    for (const moyen of [true, false]) {
      const rayon = (moyen ? 1.6 : 0.8) * kDeco, pas = (moyen ? 3.7 : 1.45) * echelle;
      const rangs = Math.floor((g.Rb - g.Ra - 2 * rayon) / pas);
      for (let j = 0; j <= rangs; j++) {
        const rr = (g.Ra + g.Rb) / 2 + (j - rangs / 2) * pas;
        const marge = Math.asin((L.AVENUE / 2 + 0.9 + rayon) / rr);
        const n = Math.floor(((s.t1 - s.t0 - 2 * marge) * rr) / pas);
        for (let i = 0; i <= n; i++) {
          if (r() > (moyen ? 0.65 : 0.78)) continue;
          const t = (s.t0 + s.t1) / 2 + (i - n / 2) * pas / rr, x = rr * Math.cos(t), z = -rr * Math.sin(t);
          if (ici.some((p) => Math.hypot(p.x - x, p.z - z) < p.s * 0.75 + rayon)) continue;
          if (moyen) {
            moyens.push({ x, z });
            poses[Math.floor(r() * poses.length)].push(new THREE.Matrix4().makeRotationY(t).scale(new THREE.Vector3().setScalar(kDeco)).setPosition(x, 0.46, z));
          } else if (!moyens.some((p) => Math.hypot(p.x - x, p.z - z) < 2.4 * kDeco)) {
            substrate(deco, M, x, 0.46, z, t, r, kDeco);
          }
        }
      }
    }
  }
  city.add(ground.build(null));
  city.add(deco.build(null));
  composants(M, city, poses);
  // Tout ce qui est posé jusqu'ici est du décor (sol, routes, rempart, petits composants) : main.js
  // l'assombrit le temps d'un filtre.
  const decor = city.children.flatMap((g) => (g.isMesh ? [g] : g.children));

  // Cœur : l'interface.
  if (L.core) { const c = buildCore(M, L.core, L.R0); city.add(c); pickables.push(...c.children.filter((o) => o.isMesh)); }
  // Bâtiments, et leurs annexes (annexes.js) : chaque bâtiment laisse les siennes en attente, le poseur
  // les ramasse et n'en fait qu'un dessin par sorte et couleur.
  const pos = new Map(), poseur = creerPoseur(M);
  for (const p of L.placed) {
    // La caméra par défaut (main.js, direction 0,12 / 0,89) voit la face +x des bâtiments du devant et
    // la face −x de ceux du fond : la cour et les voyants passent du côté vu.
    const g = buildElement(M, p.e, p.s, p.x * 0.134 + p.z * 0.991 >= 0 ? 1 : -1, true);
    g.position.set(p.x, 0.46, p.z); g.rotation.y = p.theta;
    // Un bâtiment regroupé (regroupement.js) monte avec le nombre de fichiers qu'il porte : ×1,4 à 4,
    // plafonné à ×1,8 dès 16 — un gros module se voit de loin. Le plafond était ×3 : les disques et les
    // tours rondes devenaient des aiguilles qui masquaient leurs voisins (kanboard, 23/12/2026).
    if (Array.isArray(p.e.membres) && p.e.membres.length > 1) g.scale.y = Math.min(1.8, 1 + Math.log2(p.e.membres.length) * 0.2);
    g.updateMatrix();
    poseur.ajouter(g, p.e);
    city.add(g); pickables.push(...g.children.filter((o) => o.isMesh));
    pos.set(p.e.id, p);
  }
  const annexes = poseur.finir();
  city.add(annexes.groupe); pickables.push(...annexes.maillages);
  if (L.core) pos.set(L.core.id, { r: 0, theta: 0, x: 0, z: 0, core: true });

  // Bus de données : départ radial vers le boulevard le plus proche, arc le long de celui-ci, arrivée radiale.
  const flux = [];
  for (const l of liensDessines(model)) {
    const a = pos.get(l.from), b = pos.get(l.to); if (!a || !b) continue;
    const rA = a.core ? L.R0 : a.r, rB = b.core ? L.R0 : b.r, tA = a.core ? b.theta : a.theta, tB = b.theta;
    const rr = routes.reduce((best, r) => (Math.abs(r - (rA + rB) / 2) < Math.abs(best - (rA + rB) / 2) ? r : best), routes[0]) + (((l.from.length * 7 + l.to.length * 3) % 5) - 2) * 0.22;
    let dt = tB - tA; if (dt > Math.PI) dt -= 2 * Math.PI; if (dt < -Math.PI) dt += 2 * Math.PI;
    const y = 0.62, pts = [];
    pts.push(new THREE.Vector3(rA * Math.cos(tA), y, -rA * Math.sin(tA)));
    // Un point d'arc tous les 3 de longueur (1,5 avant) et 2 segments de tube par point (3 avant) : sur un
    // grand wafer les arcs sont longs, et les tubes des bus coûtaient 3,9 s sur kanboard (17/12/2026).
    const nArc = Math.max(2, Math.ceil(Math.abs(dt) * rr / 3));
    for (let i = 0; i <= nArc; i++) { const t = tA + (dt * i) / nArc; pts.push(new THREE.Vector3(rr * Math.cos(t), y, -rr * Math.sin(t))); }
    pts.push(new THREE.Vector3(rB * Math.cos(tB), y, -rB * Math.sin(tB)));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
    const haut = new THREE.CatmullRomCurve3(pts.map((v) => v.clone().setY(v.y + 0.16)), false, 'catmullrom', 0.05);
    const coul = LINK_COLOR[l.kind] || '#ffffff', seg = Math.max(8, pts.length * 2);
    flux.push({ lien: l, curve: haut, rail: curve, seg, coul, len: haut.getLength(), kind: l.kind, refs: l.refs > 0 ? l.refs : 1 });
  }
  const bus = tracerBus(M, flux);
  city.add(bus.groupe);

  // Noms des modules au bord du wafer (voir etiquettesModules).
  const etiquettes = etiquettesModules(L);
  city.add(etiquettes.groupe);
  return { city, pickables, layout: L, radius: Rw, flux, bus, etiquettes, annexes, decor };
}

// Au-delà de ce nombre de bus, leurs tubes ont moins de pans : à 2 000 bus en tubes pleins, la carte
// graphique passait de 22 à 53 ms par image, contre 24 ms en tubes allégés (mesuré le 23/12/2026).
const BUS_PLEINS = 1000;

// Dessine les bus de données de la ville, un maillage par matière et par couleur. Chaque maillage est suivi,
// dans `morceaux`, de la place que chaque bus y occupe : fondus, ils ne s'éteignent pas un à un.
function tracerBus(M, flux) {
  const parCouleur = new Map(), groupe = new THREE.Group(), morceaux = [];
  const [pansRail, pansGorge] = flux.length > BUS_PLEINS ? [4, 3] : [8, 5];
  for (const f of flux) {
    if (!parCouleur.has(f.coul)) parCouleur.set(f.coul, { b: new Builder(), liste: [] });
    const c = parCouleur.get(f.coul);
    const tubes = [new THREE.TubeGeometry(f.rail, f.seg, 0.2, pansRail, false), new THREE.TubeGeometry(f.curve, f.seg, 0.06, pansGorge, false)];
    c.liste.push({ f, n: tubes.map((t) => t.index.count) });
    c.b.add(M.ceramic(), tubes[0]).add(M.light(f.coul, 0.6), tubes[1]);
  }
  for (const { b, liste } of parCouleur.values()) {
    b.build(null).children.slice().forEach((maillage, i) => {
      groupe.add(maillage);
      let debut = 0;
      morceaux.push({ maillage, bus: liste.map(({ f, n }) => { const m = { f, debut, n: n[i] }; debut += n[i]; return m; }) });
    });
  }
  return { groupe, morceaux };
}

// Les seuls bus que `garde(f)` retient, recopiés depuis les maillages de la ville. Recalculer leurs tubes
// figeait l'écran 1,9 s au clic sur le plus gros module d'un projet de 2 391 éléments (mesuré le 23/12/2026).
// main.js libère ces géométries au filtre suivant : elles ne partagent donc rien avec celles de la ville.
export function garderBus({ morceaux }, garde) {
  const groupe = new THREE.Group();
  for (const { maillage, bus } of morceaux) {
    const gardes = bus.filter((m) => garde(m.f)), total = gardes.reduce((s, m) => s + m.n, 0);
    if (!total) continue;
    const geo = new THREE.BufferGeometry();
    for (const [nom, { array, itemSize }] of Object.entries(maillage.geometry.attributes)) {
      const copie = new Float32Array(total * itemSize);
      let ou = 0;
      for (const { debut, n } of gardes) { copie.set(array.subarray(debut * itemSize, (debut + n) * itemSize), ou); ou += n * itemSize; }
      geo.setAttribute(nom, new THREE.BufferAttribute(copie, itemSize));
    }
    const m = new THREE.Mesh(geo, maillage.material);
    m.castShadow = maillage.castShadow; m.receiveShadow = maillage.receiveShadow;
    groupe.add(m);
  }
  return groupe;
}

// Étiquettes des noms de modules, au bord du wafer. Ce sont des boutons : main.js y isole le module.
// Une étiquette garde une taille fixe en pixels alors que la caméra, en perspective, tasse le
// bord éloigné du wafer : à 80 modules deux voisines n'y sont qu'à 40 px l'une de l'autre pour
// jusqu'à 116 px de large (mesuré le 16/12/2026, 1920×1080, 82 paires qui se recouvrent).
// Chaque étiquette essait donc le bord du wafer, puis des rayons de plus en plus lointains, et
// prend le premier dont le rectangle projeté à l'écran ne touche ni une étiquette déjà posée, ni
// un panneau (légende, limites, recherche, titre, fiche), ni le bord de la fenêtre. Sans conflit
// elle reste sur le bord, d'où un petit projet inchangé.
// Quand la fenêtre est trop petite pour tout porter autour (mesuré à 1280×720 : il reste 21
// paires à 80 modules, contre 138 avant), une étiquette finit par se poser vers l'intérieur du
// wafer plutôt que de sortir du cadre.
// Une étiquette qui dépasserait du bord de la fenêtre glisse vers l'intérieur, d'au plus la moitié de
// sa taille : elle touche encore son point d'ancrage, et sort peu à peu quand celui-ci quitte l'écran.
// La visionneuse appelle mettreAJour(camera) à chaque image ; le calcul ne recommence que si la
// caméra, la fenêtre ou un panneau a bougé.
const PAS_ETY = 0.07, RAYONS_ETY = 9, INTER_ETY = 6, MARGE_ETY = 4;
const PANNEAUX_ETY = '#titre, #ensemble, #recherche, #legende, #limites, #fiche';
// Décalage (px) qui ramène [debut, debut + taille] dans la fenêtre, marge comprise.
const glisser = (debut, taille, fenetre) => {
  const voulu = debut < MARGE_ETY ? MARGE_ETY - debut : Math.min(0, fenetre - MARGE_ETY - taille - debut);
  return Math.max(-taille / 2, Math.min(taille / 2, voulu));
};
// Trait de rappel : quand un nom s'est écarté de son bord, un trait fin le relie à l'ancrage (ax, ay) de son
// secteur. Rend [x1, y1, x2, y2], de l'ancrage au contour arrondi du nom, ou null si le nom y touche presque.
const ECART_RAPPEL = 6;
export function traitDeRappel(ax, ay, { x, y, l, h }) {
  const r = h / 2, cx = Math.max(x + r, Math.min(x + l - r, ax)), cy = y + r, d = Math.hypot(ax - cx, ay - cy);
  if (d <= r + ECART_RAPPEL) return null;
  return [ax, ay, cx + (ax - cx) * r / d, cy + (ay - cy) * r / d];
}
// Au-delà de ce nombre de modules, les noms se resserrent (index.html, .serree) : ils s'écartent moins du bord.
const NOMS_SERRES = 16;
// Un nom écarté ne revient vers son bord que s'il y a cette marge (px) : sinon il saute à chaque image d'une rotation.
const MARGE_RETOUR = 14;
function etiquettesModules(L) {
  const r0 = L.Rmax + L.ROAD + 1.5, groupe = new THREE.Group(), v = new THREE.Vector3(), items = [];
  for (const s of L.sectors) {
    const div = document.createElement('button'); div.type = 'button'; div.className = 'etiquette-module' + (L.sectors.length > NOMS_SERRES ? ' serree' : ''); div.textContent = s.module;
    const o = new CSS2DObject(div), c = Math.cos((s.t0 + s.t1) / 2), n = -Math.sin((s.t0 + s.t1) / 2);
    o.position.set(c * r0, 1.2, n * r0); groupe.add(o);
    items.push({ o, div, c, n, t0: s.t0, t1: s.t1, rang: 0, estime: 28 + 11 * s.module.length });
  }
  // Tracés posés sous les noms par brancher() ; sans page (tests), il n'y en a pas.
  let traces = null, actif = null, vue = null;
  // Point du sol projeté à l'écran, en px ; null derrière la caméra.
  const projeter = (r, c, n) => {
    v.set(c * r, 1.2, n * r).project(vue);
    return v.z > 1 ? null : [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  };
  const px = (p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
  function tracer() {
    if (!traces || !vue) return;
    let traits = '', points = '';
    for (const it of items) if (it.trait) {
      const [x1, y1, x2, y2] = it.trait;
      traits += `M${px([x1, y1])}L${px([x2, y2])}`; points += `M${px([x1, y1])}h0`;
    }
    traces.ombre.setAttribute('d', traits); traces.trait.setAttribute('d', traits); traces.point.setAttribute('d', points);
    tracerActif();
  }
  // Nom survolé ou atteint au clavier : son secteur entier s'éclaire, son trait aussi.
  function tracerActif() {
    if (!traces || !vue) return;
    let contour = [];
    if (actif) {
      const pas = Math.max(2, Math.ceil((actif.t1 - actif.t0) / 0.05));
      const arc = (r) => Array.from({ length: pas + 1 }, (_, i) => { const t = actif.t0 + (actif.t1 - actif.t0) * i / pas; return projeter(r, Math.cos(t), -Math.sin(t)); });
      contour = [...arc(L.R0), ...arc(r0).reverse()];
      if (contour.includes(null)) contour = [];
    }
    traces.secteur.setAttribute('d', contour.length ? 'M' + contour.map(px).join('L') + 'Z' : '');
    traces.vif.setAttribute('d', actif?.trait ? `M${px(actif.trait)}L${px(actif.trait.slice(2))}` : '');
  }
  let cle = '';
  // Les panneaux passent devant les étiquettes : leur place est prise d'avance. Leurs rectangles ne
  // sont relus que si l'un d'eux change de taille (ouvert, fermé, caché) ou si la fenêtre change.
  const panneaux = [...document.querySelectorAll(PANNEAUX_ETY)];
  let rects = [], fenetre = '', occupees = [];
  const veille = new ResizeObserver(() => { fenetre = ''; cle = ''; });
  for (const p of panneaux) veille.observe(p);
  return {
    groupe,
    items,
    // Pose les tracés dans la page, juste avant le calque des noms : ils passent dessous et ignorent la souris.
    brancher(calque) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'rappels'); svg.setAttribute('aria-hidden', 'true');
      traces = {};
      for (const nom of ['secteur', 'ombre', 'trait', 'vif', 'point']) {
        traces[nom] = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        traces[nom].setAttribute('class', nom); svg.appendChild(traces[nom]);
      }
      calque.before(svg);
      cle = '';
    },
    // Éclaire le secteur de ce nom (son élément), ou plus aucun (null).
    eclairer(div) { actif = items.find((it) => it.div === div) || null; tracerActif(); },
    // Rectangles pris à l'écran par les noms des modules et les panneaux, après mettreAJour.
    get occupees() { return occupees; },
    // Rend vrai quand la vue, la fenêtre ou un panneau a bougé : les noms des bâtiments (main.js) suivent alors.
    mettreAJour(camera) {
      // Taille réelle lue dans le DOM dès que les étiquettes y sont (pas avant le premier rendu).
      const W = innerWidth, H = innerHeight, mesure = items.length > 0 && items[0].div.offsetWidth > 0;
      const c2 = W + 'x' + H + '|' + mesure + '|' + camera.matrixWorld.elements.map((e) => e.toFixed(3)).join();
      if (c2 === cle) return false;
      cle = c2; vue = camera;
      if (fenetre !== W + 'x' + H) {
        fenetre = W + 'x' + H;
        rects = panneaux.map((p) => p.getBoundingClientRect()).filter((r) => r.width && r.height)
          .map((r) => ({ x: r.x, y: r.y, l: r.width, h: r.height }));
      }
      const prises = rects.slice();
      // Les plus larges d'abord : ce sont elles qui manquent de place.
      for (const it of items.slice().sort((a, b) => b.estime - a.estime)) {
        const l = mesure ? it.div.offsetWidth : it.estime, h = mesure ? it.div.offsetHeight : 26;
        let meilleur = null;
        // Rayons essayés : le bord, puis vers l'extérieur, et seulement ensuite vers l'intérieur du
        // wafer, en dernier recours quand la fenêtre est trop petite pour tout porter autour.
        for (let k = 0; k < RAYONS_ETY + INTER_ETY; k++) {
          const d = r0 * (1 + PAS_ETY * (k < RAYONS_ETY ? k : RAYONS_ETY - 1 - k));
          v.set(it.c * d, 1.2, it.n * d).project(camera);
          const x0 = (v.x + 1) / 2 * W - l / 2, y0 = (1 - v.y) / 2 * H - h / 2;
          const x = x0 + glisser(x0, l, W), y = y0 + glisser(y0, h, H);
          // Coût d'un emplacement, en px² : déborder de la fenêtre ou recouvrir vraiment une
          // étiquette posée compte 8 fois (dur) ; rester à moins de MARGE_ETY px compte une fois (doux).
          let dur = 0, doux = 0;
          const marge = k < it.rang ? MARGE_RETOUR : MARGE_ETY;
          if (v.z > 1) dur = 1e7;
          else {
            dur = (Math.max(0, -x) + Math.max(0, x + l - W)) * h + (Math.max(0, -y) + Math.max(0, y + h - H)) * l;
            doux = (Math.min(MARGE_ETY, MARGE_ETY - x) + Math.min(MARGE_ETY, x + l + MARGE_ETY - W)) * h
              + (Math.min(MARGE_ETY, MARGE_ETY - y) + Math.min(MARGE_ETY, y + h + MARGE_ETY - H)) * l;
            for (const p of prises) {
              const dx = Math.min(x + l, p.x + p.l) - Math.max(x, p.x), dy = Math.min(y + h, p.y + p.h) - Math.max(y, p.y);
              dur += Math.max(0, dx) * Math.max(0, dy);
              doux += Math.max(0, dx + marge) * Math.max(0, dy + marge);
            }
          }
          // Vers l'intérieur du wafer, l'étiquette recouvre la ville : elle ne s'y pose que si elle
          // perd ailleurs plus du huitième d'elle-même.
          const air = 8 * dur + doux + (k >= RAYONS_ETY ? l * h : 0);
          if (!meilleur || air < meilleur.air) meilleur = { air, k, d, x, y, l, h, gx: x - x0, gy: y - y0 };
          if (v.z <= 1 && dur === 0 && doux === 0) break;
        }
        it.o.position.set(it.c * meilleur.d, 1.2, it.n * meilleur.d);
        // CSS2DRenderer pose ce point de l'étiquette (en fraction de sa taille) sur l'ancrage projeté.
        it.o.center.set(0.5 - meilleur.gx / l, 0.5 - meilleur.gy / h);
        prises.push(meilleur);
        it.rang = meilleur.k;
        const bord = projeter(r0, it.c, it.n);
        it.trait = bord && traitDeRappel(...bord, meilleur);
      }
      tracer();
      occupees = prises;
      return true;
    },
  };
}
