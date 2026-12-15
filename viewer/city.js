// Assemble la ville : disque de silicium (le « wafer »), plaques des quartiers, boulevards
// circulaires à gorge lumineuse entre les couches, avenues entre les modules, bâtiments, et bus de
// données entre les éléments liés.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { Builder, buildCore, buildElement, substrate, seeded } from './kit.js';
import { LINK_COLOR } from './materials.js';
import { layoutRadial } from './layout.js';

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
    counts.get(from)[1]++;
    counts.get(to)[0]++;
  }

  // Le wafer : disque biseauté, méplat d'orientation, couronne de broches comme une carte-mère.
  ground.lathe(M.gunmetal(), [[0, -1.4], [Rw, -1.4], [Rw, 0], [0, 0]], 0, 0, 0, 180);
  // Rempart : couronne de segments blancs, chacun percé d'une fente lumineuse (bleue ou ambrée) et
  // d'une grille, couronnés d'un chemin de ronde ; c'est le bord de la carte.
  const nSeg = Math.max(12, Math.round((2 * Math.PI * Rw) / 16)), rRem = Rw + 0.9;
  ground.lathe(M.gunmetal(), [[0, -3.2], [Rw, -3.2], [rRem + 1.1, -2.6], [rRem + 1.1, -1.0], [0, -1.0]], 0, 0, 0, 200);
  ground.ring(M.metal(), rRem + 1.08, 0.11, 0, -2.45, 0, 200);
  for (let i = 0; i < nSeg; i++) {
    const t = ((i + 0.5) / nSeg) * Math.PI * 2, ct = Math.cos(t), st = -Math.sin(t), lg = ((2 * Math.PI * rRem) / nSeg) * 0.95, haut = i % 3 === 0 ? 2.2 : 1.7;
    ground.box(M.ceramic(), 1.9, haut + 1.0, lg, ct * rRem, -1.0, st * rRem, t, 0.12);
    ground.add(M.ceramic(), sectorPlate(Rw - 2.6, rRem + 0.9, t - Math.PI / nSeg, t + Math.PI / nSeg, 0.32, haut + 0.06));
    const coul = i % 3 ? '#279fff' : '#ff942e';
    for (const side of [-1, 1]) {
      const u = side * lg * 0.36;
      ground.slab(M.dark(), 0.45, 0.04, 0.32, ct * rRem - st * u, haut + 0.18, st * rRem + ct * u, t);
    }
    ground.box(M.deep(), 0.12, 0.6, lg * 0.6, ct * (rRem + 0.95), -0.55, st * (rRem + 0.95), t, 0.02);
    ground.slab(M.light(coul, 1.6), 0.08, 0.42, lg * 0.5, ct * (rRem + 1.04), -0.46, st * (rRem + 1.04), t);
    if (i % 2) for (let q = 0; q < 5; q++) ground.slab(M.dark(), 0.06, 0.05, lg * 0.3, ct * (rRem + 0.97), 0.2 + q * 0.18, st * (rRem + 0.97), t);
  }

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
    ground.lathe(M.ceramic(), [[r - 1.5, 0], [r - 1.5, 0.3], [r - 1.25, 0.45], [r - 0.32, 0.45], [r - 0.32, 0.18], [r + 0.32, 0.18], [r + 0.32, 0.45], [r + 1.25, 0.45], [r + 1.5, 0.3], [r + 1.5, 0]], 0, 0, 0, 220);
    ground.ring(M.light(r === routes[0] ? '#4fb8ff' : '#ffb347', r === routes[0] ? 1 : 0.5), r, 0.06, 0, 0.24, 0, 220);
    for (const bord of [-1, 1]) ground.ring(M.gunmetal(), r + bord * 1.15, 0.11, 0, 0.45, 0, 220);
  }
  // Avenues : une à chaque frontière de module, du cœur au bord.
  // Conduits : deux rails blancs et un canal lumineux bleu, du cœur jusqu'au rempart.
  for (const s of L.sectors) {
    const L0 = L.R0 + 1, L1 = Rw + 0.2, len = L1 - L0, mid = (L0 + L1) / 2, ct = Math.cos(s.t0), st = -Math.sin(s.t0), nx = Math.sin(s.t0), nz = Math.cos(s.t0);
    ground.box(M.gunmetal(), len, 0.3, 2.1, ct * mid, 0, st * mid, s.t0, 0.06);
    for (const sg of [1, -1]) ground.box(M.ceramic(), len, 0.75, 0.6, ct * mid + nx * sg * 0.75, 0, st * mid + nz * sg * 0.75, s.t0, 0.14);
    ground.slab(M.light('#189fff', 1.1), len, 0.09, 0.5, ct * mid, 0.65, st * mid, s.t0);
    for (const r of routes) for (const sg of [-1, 1]) {
      const x = ct * r + nx * sg, z = st * r + nz * sg;
      ground.box(M.gunmetal(), 3.2, 0.85, 1.3, x, 0, z, s.t0);
      ground.slab(M.light('#ff9c34', 0.95), 1.9, 0.04, 0.22, x, 0.86, z, s.t0);
    }
  }
  // Plaques des quartiers (une par couche et par module).
  for (const g of L.rings) for (const s of L.sectors) {
    if (!L.placed.some((p) => p.e.layer === g.layer && p.e.module === s.module)) continue;
    ground.add(M.ceramic(), sectorPlate(g.Ra - 0.6, g.Rb + 0.6, s.t0, s.t1, L.AVENUE / 2 + 0.2, 0.25));
    ground.add(M.gunmetal(), sectorPlate(g.Ra - 0.15, g.Rb + 0.15, s.t0, s.t1, L.AVENUE / 2 + 0.65, 0.3));
    ground.add(M.circuit(), sectorPlate(g.Ra + 0.1, g.Rb - 0.1, s.t0, s.t1, L.AVENUE / 2 + 0.9, 0.34));
  }
  // Substrat : grille polaire de points libres dans chaque plaque, loin des bâtiments et des bords.
  const deco = new Builder();
  for (const g of L.rings) for (const s of L.sectors) {
    const ici = L.placed.filter((p) => p.e.layer === g.layer && p.e.module === s.module); if (!ici.length) continue;
    const r = seeded(g.layer + s.module), PAS = 1.25;
    for (let rr = g.Ra + 0.7; rr <= g.Rb - 0.5; rr += PAS) {
      const marge = (L.AVENUE / 2 + 1.4) / rr, n = Math.floor(((s.t1 - s.t0 - 2 * marge) * rr) / PAS);
      for (let i = 0; i <= n; i++) {
        const t = s.t0 + marge + (i / Math.max(1, n)) * (s.t1 - s.t0 - 2 * marge), x = rr * Math.cos(t), z = -rr * Math.sin(t);
        if (ici.some((p) => Math.hypot(p.x - x, p.z - z) < p.s * 0.75 + 0.7)) continue;
        if (r() < 0.62) substrate(deco, M, x + (r() - 0.5) * 0.3, 0.46, z + (r() - 0.5) * 0.3, t, r);
      }
    }
  }
  city.add(ground.build(null));
  city.add(deco.build(null));

  // Cœur : l'interface.
  const rotors = [];
  if (L.core) { const c = buildCore(M, L.core, L.R0); city.add(c); pickables.push(...c.children.filter((o) => o.isMesh)); rotors.push(...(c.userData.rotors || [])); }
  // Bâtiments.
  const pos = new Map();
  for (const p of L.placed) {
    const g = buildElement(M, p.e, p.s);
    g.position.set(p.x, 0.46, p.z); g.rotation.y = p.theta;
    city.add(g); pickables.push(...g.children);
    pos.set(p.e.id, p);
  }
  if (L.core) pos.set(L.core.id, { r: 0, theta: 0, x: 0, z: 0, core: true });

  // Bus de données : départ radial vers le boulevard le plus proche, arc le long de celui-ci, arrivée radiale.
  const bus = new Map(), flux = [];
  for (const l of model.links) {
    const a = pos.get(l.from), b = pos.get(l.to); if (!a || !b) continue;
    const rA = a.core ? L.R0 : a.r, rB = b.core ? L.R0 : b.r, tA = a.core ? b.theta : a.theta, tB = b.theta;
    const rr = routes.reduce((best, r) => (Math.abs(r - (rA + rB) / 2) < Math.abs(best - (rA + rB) / 2) ? r : best), routes[0]) + (((l.from.length * 7 + l.to.length * 3) % 5) - 2) * 0.22;
    let dt = tB - tA; if (dt > Math.PI) dt -= 2 * Math.PI; if (dt < -Math.PI) dt += 2 * Math.PI;
    const y = 0.62, pts = [];
    pts.push(new THREE.Vector3(rA * Math.cos(tA), y, -rA * Math.sin(tA)));
    const nArc = Math.max(2, Math.ceil(Math.abs(dt) * rr / 1.5));
    for (let i = 0; i <= nArc; i++) { const t = tA + (dt * i) / nArc; pts.push(new THREE.Vector3(rr * Math.cos(t), y, -rr * Math.sin(t))); }
    pts.push(new THREE.Vector3(rB * Math.cos(tB), y, -rB * Math.sin(tB)));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
    const haut = new THREE.CatmullRomCurve3(pts.map((v) => v.clone().setY(v.y + 0.16)), false, 'catmullrom', 0.05);
    const coul = LINK_COLOR[l.kind] || '#ffffff', seg = Math.max(8, pts.length * 3);
    if (!bus.has(coul)) bus.set(coul, new Builder());
    bus.get(coul).add(M.ceramic(), new THREE.TubeGeometry(curve, seg, 0.2, 8, false));
    bus.get(coul).add(M.light(coul, 0.6), new THREE.TubeGeometry(haut, seg, 0.06, 5, false));
    flux.push({ curve: haut, coul, len: haut.getLength(), kind: l.kind });
  }
  for (const b of bus.values()) city.add(b.build(null));

  // Noms des modules au bord du wafer.
  for (const s of L.sectors) {
    const t = (s.t0 + s.t1) / 2, r = L.Rmax + L.ROAD + 1.5;
    const div = document.createElement('div'); div.className = 'etiquette-module'; div.textContent = s.module;
    const o = new CSS2DObject(div); o.position.set(Math.cos(t) * r, 1.2, -Math.sin(t) * r); city.add(o);
  }
  return { city, pickables, layout: L, radius: Rw, flux, rotors };
}
