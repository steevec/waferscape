// Matières de la ville : céramique blanche à joints de panneaux, céramique sombre des retraits,
// métal des pales et des tuyaux, verre des dômes et des cuves, lumières émissives par genre.
// Toutes les matières sont partagées (une instance par teinte) pour que la fusion des géométries
// garde peu d'appels de dessin.
import * as THREE from 'three';

// Couleur de lumière par genre d'élément : on reconnaît le genre à sa lumière, pas à sa coque.
// Du bleu à l'ambre seulement, comme sur l'image de référence : ni violet, ni rose, ni vert vif. Jusqu'au
// 23/12/2026, dix teintes couvraient tout le cercle et la ville virait au néon.
export const ACCENT = {
  entry: '#6cc8ff', page: '#1f7dff', component: '#22c4ee', style: '#b9d6ff',
  class: '#4a78ff', functions: '#ffdca6', routes: '#ff6a35', test: '#46d8c0',
  model: '#ffc64a', table: '#ff951f',
};
// L'import est bleu et non turquoise : il se confondait avec le genre « Tests » (25/12/2026).
export const LINK_COLOR = { include: '#ffcf8a', import: '#4aa6ff', http: '#41d9ff', call: '#8fb4ff', path: '#c3cfdd', sql: '#ffb347', fk: '#ffb347' };

const CERAMIC = new THREE.Color('#f3f5f7');

// Textures de coque par niveau de complexité (0 = lisse, 3 = très chargé). Chaque niveau dessine
// en une passe deux cartes alignées :
//   - relief (gris = plat, sombre = creux) : joints de panneaux, grilles, trappes, rivets ;
//   - lueur (noir = éteint) : diodes et fentes allumées, teintées par la couleur du genre.
// Un fichier simple garde de grands panneaux nus ; un fichier complexe se couvre de petits panneaux,
// d'aérations et de voyants. Elles se répètent en coordonnées « monde » (voir boxUV dans kit.js).
const NIVEAUX = [
  { prof: 2, min: 300, arret: 0.55, grille: 0.0, rond: 0.05, trappe: 0.0, rivets: 0.0, diode: 0.0 },
  { prof: 4, min: 130, arret: 0.3, grille: 0.16, rond: 0.1, trappe: 0.08, rivets: 0.0, diode: 0.04 },
  { prof: 5, min: 80, arret: 0.18, grille: 0.26, rond: 0.12, trappe: 0.16, rivets: 0.2, diode: 0.14 },
  { prof: 6, min: 46, arret: 0.08, grille: 0.34, rond: 0.14, trappe: 0.22, rivets: 0.45, diode: 0.3 },
];
function panelTextures(niveau) {
  const P = NIVEAUX[niveau], S = 1024;
  const mk = (fond) => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = fond; g.fillRect(0, 0, S, S); return [c, g]; };
  const [cb, g] = mk('#808080'), [cl, l] = mk('#000000');
  let seed = 1234 + niveau * 977; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const seam = (x, y, w, h) => {
    g.strokeStyle = '#3a3a3a'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    g.strokeStyle = '#a8a8a8'; g.lineWidth = 1; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
  };
  const feuille = (x, y, w, h) => {
    seam(x, y, w, h);
    if (r() < P.grille && w > 50 && h > 36) { // grille d'aération, parfois rétroéclairée
      g.fillStyle = '#545454'; const n = Math.floor(h / 9), lum = r() < P.diode * 1.5;
      for (let i = 1; i < n - 1; i++) { g.fillRect(x + w * 0.18, y + i * 9, w * 0.64, 4); if (lum) { l.fillStyle = 'rgba(255,255,255,.55)'; l.fillRect(x + w * 0.18, y + i * 9 + 1, w * 0.64, 2); } }
    } else if (r() < P.trappe && w > 40 && h > 40) { // trappe en creux à vis
      g.fillStyle = '#6c6c6c'; g.fillRect(x + w * 0.22, y + h * 0.22, w * 0.56, h * 0.56);
      g.fillStyle = '#9c9c9c'; for (const [u, v] of [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]]) { g.beginPath(); g.arc(x + w * u, y + h * v, 2.5, 0, 7); g.fill(); }
    } else if (r() < P.rond) { g.fillStyle = '#626262'; g.beginPath(); g.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.16, 0, 7); g.fill(); }
    const motif = r();
    if (niveau >= 1 && motif < 0.07 && w > 70 && h > 60) { // nid d'abeille en creux
      g.strokeStyle = '#5c5c5c'; g.lineWidth = 2; const R6 = 9;
      for (let yy = y + 14; yy < y + h - 12; yy += R6 * 1.5) for (let xx = x + 14 + ((Math.round((yy - y) / (R6 * 1.5)) % 2) * R6 * 0.87); xx < x + w - 12; xx += R6 * 1.74) {
        g.beginPath(); for (let k = 0; k < 6; k++) { const t = Math.PI / 6 + (k * Math.PI) / 3; g.lineTo(xx + R6 * Math.cos(t), yy + R6 * Math.sin(t)); } g.closePath(); g.stroke();
      }
    } else if (niveau >= 1 && motif < 0.13 && w > 60) { // chevrons de guidage
      g.fillStyle = '#6a6a6a'; const n = Math.floor((w - 20) / 22);
      for (let k = 0; k < n; k++) { const xx = x + 12 + k * 22, yy = y + h / 2; g.beginPath(); g.moveTo(xx, yy - 7); g.lineTo(xx + 9, yy); g.lineTo(xx, yy + 7); g.lineTo(xx + 5, yy + 7); g.lineTo(xx + 14, yy); g.lineTo(xx + 5, yy - 7); g.fill(); }
    } else if (motif < 0.2 && w > 50 && h > 24) { // code-barres / marquage
      g.fillStyle = '#5a5a5a'; let xx = x + 10; while (xx < x + Math.min(w - 10, 90)) { const bw = 1 + Math.floor(r() * 4); g.fillRect(xx, y + 10, bw, 12); xx += bw + 1 + Math.floor(r() * 3); }
    } else if (motif < 0.27 && w > 40 && h > 50) { // fentes arrondies verticales
      g.fillStyle = '#4e4e4e'; const n = Math.min(6, Math.floor((w - 16) / 12));
      for (let k = 0; k < n; k++) { const xx = x + 12 + k * 12, hh = h * 0.5; g.beginPath(); g.roundRect(xx, y + h * 0.25, 6, hh, 3); g.fill(); if (r() < P.diode) { l.fillStyle = 'rgba(255,255,255,.6)'; l.fillRect(xx + 2, y + h * 0.25 + 3, 2, hh - 6); } }
    }
    if (r() < P.rivets) { g.fillStyle = '#a4a4a4'; const n = Math.max(2, Math.floor(w / 26)); for (let i = 0; i < n; i++) { g.beginPath(); g.arc(x + 8 + ((w - 16) * i) / (n - 1), y + 9, 1.8, 0, 7); g.fill(); } }
    if (r() < P.diode) { // voyant : petite fente allumée au bord du panneau
      const lw = Math.min(w * 0.4, 40 + r() * 40), lx = x + 10 + r() * Math.max(1, w - lw - 20), ly = y + h - 12;
      g.fillStyle = '#4c4c4c'; g.fillRect(lx - 2, ly - 2, lw + 4, 8);
      l.fillStyle = '#ffffff'; l.fillRect(lx, ly, lw, 4);
    }
  };
  const split = (x, y, w, h, depth) => {
    if (depth >= P.prof || (w < P.min && h < P.min) || (depth > 1 && r() < P.arret)) return feuille(x, y, w, h);
    const k = 0.3 + r() * 0.4;
    if (w > h ? r() < 0.8 : r() < 0.2) { split(x, y, w * k, h, depth + 1); split(x + w * k, y, w * (1 - k), h, depth + 1); }
    else { split(x, y, w, h * k, depth + 1); split(x, y + h * k, w, h * (1 - k), depth + 1); }
  };
  const n = niveau === 0 ? 2 : 4;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) split((i * S) / n, (j * S) / n, S / n, S / n, 0);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
  return { relief: tex(cb, false), lueur: P.diode > 0 ? tex(cl, true) : null };
}

// Circuit imprimé : pistes orthogonales à coudes à 45°, pastilles, vias ; quelques pistes
// rétroéclairées (carte de lueur). Sert au plateau supérieur des quartiers.
function circuitTextures() {
  const S = 1024;
  const mk = (fond) => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = fond; g.fillRect(0, 0, S, S); return [c, g]; };
  const [cb, g] = mk('#808080'), [cl, l] = mk('#000000');
  let seed = 4242; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.lineCap = l.lineCap = 'round'; g.lineJoin = l.lineJoin = 'round';
  for (let i = 0; i < 70; i++) {
    let x = Math.round(r() * 32) * 32, y = Math.round(r() * 32) * 32; const pts = [[x, y]];
    for (let k = 0; k < 4; k++) {
      const d = Math.floor(r() * 4), L = 40 + Math.floor(r() * 6) * 32;
      if (d === 0) x += L; else if (d === 1) y += L; else if (d === 2) { x += L * 0.7; y += L * 0.7; } else { x -= L * 0.7; y += L * 0.7; }
      pts.push([x, y]);
    }
    const large = r() < 0.25 ? 9 : 5;
    for (const [ctx, col, lw] of [[g, '#5e5e5e', large + 4], [g, '#9a9a9a', large]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); pts.forEach(([a, b], n) => (n ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.stroke(); }
    if (r() < 0.22) { l.strokeStyle = 'rgba(255,255,255,.85)'; l.lineWidth = large * 0.5; l.beginPath(); pts.forEach(([a, b], n) => (n ? l.lineTo(a, b) : l.moveTo(a, b))); l.stroke(); }
    for (const [a, b] of [pts[0], pts[pts.length - 1]]) { g.fillStyle = '#b4b4b4'; g.beginPath(); g.arc(a, b, large + 3, 0, 7); g.fill(); g.fillStyle = '#505050'; g.beginPath(); g.arc(a, b, 3, 0, 7); g.fill(); }
  }
  for (let i = 0; i < 26; i++) { // empreintes de composants
    const x = r() * S, y = r() * S, w = 40 + r() * 80, h = 24 + r() * 50;
    g.strokeStyle = '#6a6a6a'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    g.fillStyle = '#a0a0a0'; for (let k = 0; k < w / 10; k++) { g.fillRect(x + 4 + k * 10, y - 7, 5, 6); g.fillRect(x + 4 + k * 10, y + h + 1, 5, 6); }
  }
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 16, 1 / 16); t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
  return { relief: tex(cb, false), lueur: tex(cl, true) };
}

// Niveau de texture d'un élément selon sa complexité (0..1).
export const niveauDe = (c) => (c < 0.18 ? 0 : c < 0.42 ? 1 : c < 0.68 ? 2 : 3);

// Cartes PBR photographiées (CC0, voir docs/CREDITS.md), 1K, répétées en unités du monde :
// boxUV pose 9 unités par tuile, `rep` resserre le grain (rep = 3 : une tuile tous les 3 m).
// Les cartes de rugosité sont des facteurs : la rugosité finale = roughness × carte (canal G).
// On divise donc la rugosité voulue par la moyenne de la carte pour garder le même aspect moyen.
const PBR = {
  brosse: { rep: 3, rugMoy: 0.41, cartes: { map: 'metal_brosse_couleur', normalMap: 'metal_brosse_normale', roughnessMap: 'metal_brosse_rugosite' } },
  poli: { rep: 2, rugMoy: 0.035, cartes: { map: 'metal_poli_couleur', normalMap: 'metal_poli_normale', roughnessMap: 'metal_poli_rugosite' } },
  // La céramique garde son relief procédural (bumpMap) : three.js n'applique pas une normalMap
  // en plus d'une bumpMap, elle ne reçoit donc qu'un grain de rugosité.
  ceramique: { rep: 4, rugMoy: 0.365, cartes: { roughnessMap: 'ceramique_rugosite' } },
};
function chargerPBR(aniso) {
  const loader = new THREE.TextureLoader(), sortie = {};
  for (const [nom, def] of Object.entries(PBR)) {
    sortie[nom] = { rug: (r) => r / def.rugMoy };
    for (const [slot, fichier] of Object.entries(def.cartes)) {
      const t = loader.load(`./viewer/textures/${fichier}.jpg`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9 / def.rep, 9 / def.rep); t.anisotropy = aniso;
      t.colorSpace = slot === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      sortie[nom][slot] = t;
    }
  }
  return sortie;
}
const cartesDe = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'rug'));

export function createMaterials(renderer) {
  const tex = NIVEAUX.map((_, i) => panelTextures(i));
  const circuit = circuitTextures();
  const aniso = renderer.getMaxAnisotropy();
  for (const t of tex) { t.relief.anisotropy = aniso; if (t.lueur) t.lueur.anisotropy = aniso; }
  const pbr = chargerPBR(aniso);
  const cache = new Map();
  const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  return {
    // Céramique légèrement teintée par la couleur du genre (5 %) : la ville reste
    // claire, le genre se devine à la coque et se confirme à la lumière.
    // Les voyants de la coque (niveaux 2 et 3) prennent la couleur du genre.
    ceramic: (tint, niveau = 1) => once('cer' + (tint || '') + niveau, () => {
      const t = tex[niveau], m = new THREE.MeshStandardMaterial({
        color: tint ? CERAMIC.clone().lerp(new THREE.Color(tint), 0.05) : CERAMIC, roughness: pbr.ceramique.rug(0.4 - niveau * 0.03), roughnessMap: pbr.ceramique.roughnessMap, metalness: 0.04, bumpMap: t.relief, bumpScale: 2.4 + niveau * 0.5,
      });
      if (tint && t.lueur && niveau >= 2) { m.emissiveMap = t.lueur; m.emissive = new THREE.Color(tint); m.emissiveIntensity = niveau === 3 ? 5 : 3.5; }
      return m;
    }),
    // Rempart : la même céramique blanche, à peine plus sombre que les coques (image de référence).
    rempart: () => once('rempart', () => new THREE.MeshStandardMaterial({ color: '#eceef1', roughness: pbr.ceramique.rug(0.42), roughnessMap: pbr.ceramique.roughnessMap, metalness: 0.04, bumpMap: tex[1].relief, bumpScale: 2.9 })),
    // Plateau des quartiers : céramique gravée d'un circuit, pistes légèrement rétroéclairées.
    circuit: () => once('circuit', () => new THREE.MeshStandardMaterial({ color: '#3a4049', roughness: 0.42, metalness: 0.65, bumpMap: circuit.relief, bumpScale: 2.6, emissiveMap: circuit.lueur, emissive: new THREE.Color('#4fb8ff'), emissiveIntensity: 1.3 })),
    // Métal sombre du substrat (plaques intermédiaires, socles).
    gunmetal: () => once('gunmetal', () => new THREE.MeshStandardMaterial({ ...cartesDe(pbr.brosse), color: '#565d66', roughness: pbr.brosse.rug(0.42), metalness: 0.5 })),
    chrome: () => once('chrome', () => new THREE.MeshStandardMaterial({ ...cartesDe(pbr.poli), color: '#e4e8ec', roughness: pbr.poli.rug(0.16), metalness: 1 })),
    smooth: () => once('smooth', () => new THREE.MeshStandardMaterial({ color: '#f2f3f5', roughness: 0.32, metalness: 0.02 })),
    dark: () => once('dark', () => new THREE.MeshStandardMaterial({ color: '#8e959e', roughness: 0.62, metalness: 0.1 })),
    deep: () => once('deep', () => new THREE.MeshStandardMaterial({ color: '#3f454d', roughness: 0.7, metalness: 0.2 })),
    metal: () => once('metal', () => new THREE.MeshStandardMaterial({ ...cartesDe(pbr.brosse), color: '#cfd4da', roughness: pbr.brosse.rug(0.28), metalness: 0.85 })),
    // Verre translucide simple, sans transmission : toute matière à transmission oblige three à redessiner
    // la scène entière dans un tampon à chaque image. Mesuré le 16/12/2026 (démo, 1920×1080, RTX 5060 Ti) :
    // 1 126 → 586 appels de dessin par image (vue d'ensemble), 13,5 → 6,75 millions de triangles.
    // Pas de réfraction depuis lors (décision de Steeve, option B) : le contenu reste lisible à travers la paroi.
    glass: () => once('glass', () => new THREE.MeshPhysicalMaterial({
      color: '#ffffff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false, specularIntensity: 1, envMapIntensity: 1.2,
    })),
    light: (hex, k = 1) => once('em' + hex + k, () => new THREE.MeshStandardMaterial({ color: '#111', emissive: new THREE.Color(hex), emissiveIntensity: 4.2 * k, roughness: 0.4 })),
  };
}
