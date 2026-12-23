import { texte } from './langue.js';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Les pièces partagent géométries et matières. On garde les maillages à plat
// pour que la sélection de la ville puisse viser directement chaque enfant.
export async function loadParts(kinds = []) {
  const parts = new Map(), loader = new GLTFLoader();
  await Promise.all(kinds.map(async kind => {
    try {
      const { scene } = await loader.loadAsync('./viewer/models/' + kind + '.glb');
      const bounds = new THREE.Box3().setFromObject(scene, true);
      const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
      const span = Math.max(size.x, size.z);
      if (!(span > 0 && Number.isFinite(span))) throw new Error('Emprise invalide');
      const meshes = [];
      scene.traverse(obj => {
        if (!obj.isMesh) return;
        const geo = obj.geometry.clone().applyMatrix4(obj.matrixWorld);
        geo.translate(-center.x, -bounds.min.y, -center.z);
        geo.scale(1 / span, 1 / span, 1 / span);
        if (!geo.attributes.normal) geo.computeVertexNormals();
        const mat = obj.material;
        mat.metalness = 0.38;
        mat.roughness = 0.48;
        // Lueur neutre : teintée de la couleur du genre, elle virait l'alu au violet et le graphite au brun.
        // Le genre se lit au liseré du socle.
        mat.emissive.set('#ffffff');
        mat.emissiveMap = mat.map;
        mat.emissiveIntensity = 0.22;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = mesh.receiveShadow = true;
        meshes.push(mesh);
      });
      if (meshes.length) parts.set(kind, meshes);
    } catch (error) {
      console.warn(texte('3D part unavailable, using procedural geometry', 'Pièce 3D indisponible, repli procédural'), kind, error);
    }
  }));
  return parts;
}
