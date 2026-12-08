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

// Texture de joints : découpage récursif en panneaux, quelques grilles d'aération. Servie comme
// carte de relief (gris = plat, sombre = creux) ; elle se répète en coordonnées « monde » (voir boxUV).
function panelTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  let seed = 1234; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const seam = (x, y, w, h) => {
    g.strokeStyle = '#3a3a3a'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    g.strokeStyle = '#a8a8a8'; g.lineWidth = 1; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
  };
  const split = (x, y, w, h, depth) => {
    if (depth > 4 || (w < 120 && h < 120) || (depth > 1 && r() < 0.25)) {
      seam(x, y, w, h);
      if (r() < 0.18 && w > 60 && h > 40) { // grille d'aération
        g.fillStyle = '#5a5a5a'; const n = Math.floor(h / 10);
        for (let i = 1; i < n - 1; i++) g.fillRect(x + w * 0.2, y + i * 10, w * 0.6, 4);
      } else if (r() < 0.12) { g.fillStyle = '#6a6a6a'; g.beginPath(); g.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.12, 0, 7); g.fill(); }
      return;
    }
    if (w > h ? r() < 0.8 : r() < 0.2) { const k = 0.3 + r() * 0.4; split(x, y, w * k, h, depth + 1); split(x + w * k, y, w * (1 - k), h, depth + 1); }
    else { const k = 0.3 + r() * 0.4; split(x, y, w, h * k, depth + 1); split(x, y + h * k, w, h * (1 - k), depth + 1); }
  };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) split(i * S / 4, j * S / 4, S / 4, S / 4, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function createMaterials(renderer) {
  const panel = panelTexture();
  panel.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const cache = new Map();
  const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  return {
    // Céramique légèrement teintée par la couleur du genre (5 %) : la ville reste blanche.
    ceramic: (tint) => once('cer' + (tint || ''), () => new THREE.MeshStandardMaterial({
      color: tint ? CERAMIC.clone().lerp(new THREE.Color(tint), 0.06) : CERAMIC, roughness: 0.46, metalness: 0.02, bumpMap: panel, bumpScale: 3.2,
    })),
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
