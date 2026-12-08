// Matières de la ville : céramique blanche à joints de panneaux, céramique sombre des retraits,
// métal des pales et des tuyaux, verre des dômes et des cuves, lumières émissives par genre.
// Toutes les matières sont partagées (une instance par teinte) pour que la fusion des géométries
// garde peu d'appels de dessin.
import * as THREE from 'three';

// Couleur de lumière par genre d'élément : on reconnaît le genre à sa lumière, pas à sa coque.
export const ACCENT = {
  entry: '#ffcf8a', page: '#41d9ff', component: '#41d9ff', style: '#ff7ad9',
  class: '#9d7bff', functions: '#c58bff', routes: '#ff9a3c', test: '#5dffa8',
  model: '#ffd166', table: '#ffb347',
};
export const LINK_COLOR = { include: '#ffcf8a', import: '#41d9ff', http: '#41d9ff', call: '#9d7bff', sql: '#ffb347', fk: '#ffb347' };

const CERAMIC = new THREE.Color('#dfe3e8');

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

// Niveau de texture d'un élément selon sa complexité (0..1).
export const niveauDe = (c) => (c < 0.18 ? 0 : c < 0.42 ? 1 : c < 0.68 ? 2 : 3);

export function createMaterials(renderer) {
  const tex = NIVEAUX.map((_, i) => panelTextures(i));
  const aniso = renderer.capabilities.getMaxAnisotropy();
  for (const t of tex) { t.relief.anisotropy = aniso; if (t.lueur) t.lueur.anisotropy = aniso; }
  const cache = new Map();
  const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  return {
    // Céramique légèrement teintée par la couleur du genre (5 %) : la ville reste blanche.
    // Les voyants de la coque (niveaux 2 et 3) prennent la couleur du genre.
    ceramic: (tint, niveau = 1) => once('cer' + (tint || '') + niveau, () => {
      const t = tex[niveau], m = new THREE.MeshStandardMaterial({
        color: tint ? CERAMIC.clone().lerp(new THREE.Color(tint), 0.06) : CERAMIC, roughness: 0.46 - niveau * 0.03, metalness: 0.02, bumpMap: t.relief, bumpScale: 2.4 + niveau * 0.5,
      });
      if (tint && t.lueur && niveau >= 2) { m.emissiveMap = t.lueur; m.emissive = new THREE.Color(tint); m.emissiveIntensity = niveau === 3 ? 5 : 3.5; }
      return m;
    }),
    smooth: () => once('smooth', () => new THREE.MeshStandardMaterial({ color: '#f2f3f5', roughness: 0.32, metalness: 0.02 })),
    dark: () => once('dark', () => new THREE.MeshStandardMaterial({ color: '#8e959e', roughness: 0.62, metalness: 0.1 })),
    deep: () => once('deep', () => new THREE.MeshStandardMaterial({ color: '#4a5059', roughness: 0.7, metalness: 0.2 })),
    metal: () => once('metal', () => new THREE.MeshStandardMaterial({ color: '#cfd4da', roughness: 0.28, metalness: 0.85 })),
    glass: () => once('glass', () => new THREE.MeshPhysicalMaterial({
      color: '#ffffff', roughness: 0.03, metalness: 0, transmission: 1, thickness: 0.4, ior: 1.42, specularIntensity: 1, envMapIntensity: 1.2,
    })),
    light: (hex, k = 1) => once('em' + hex + k, () => new THREE.MeshStandardMaterial({ color: '#111', emissive: new THREE.Color(hex), emissiveIntensity: 7 * k, roughness: 0.4 })),
  };
}
