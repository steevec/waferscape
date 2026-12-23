// Pièces 3D (GLB) disponibles sur ce poste, et celles qu'un modèle demande.
// Partagé par bin/waferscape.js et par un serveur qui héberge la visionneuse sous sa propre adresse.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { profile, seconde, variants } from '../viewer/variants.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export function modelPath(name) {
  const local = path.join(root, 'viewer', 'models', name + '.glb');
  if (!variants.includes(name) || fs.existsSync(local)) return local;
  return path.join(root, 'assets-src', 'variantes', name, name + '_trellis.glb');
}

// Noms des pièces présentes sur le disque dont les bâtiments de `m` ont besoin.
export function piecesDe(m) {
  return [...new Set(m.elements.flatMap(e => {
    const { key, base } = profile(e);
    // Les deux pièces d'un profil : la scène tire entre elles, et la première sert de repli.
    return [key, seconde(key), base];
  }))].filter(name => name && fs.existsSync(modelPath(name)));
}
