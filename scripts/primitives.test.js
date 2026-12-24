// Constructions rapides de viewer/primitives.js : elles doivent rendre, au bit près, ce que rendaient les
// géométries de three qu'elles remplacent. Un écart changerait l'image de toute la ville.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { blocBiseaute, boxUV, deplier, tubesAPlat } from '../viewer/primitives.js';

function memes(a, b, quoi) {
  for (const nom of ['position', 'normal', 'uv']) assert.deepEqual(a.attributes[nom].array, b.attributes[nom].array, `${quoi} : ${nom}`);
}

test('un bloc biseauté est celui de RoundedBoxGeometry, quelles que soient ses cotes', () => {
  for (const [w, h, d, r] of [[1, 1, 1, 0.1], [7.3, 0.4, 2.9, 0.12], [0.03, 12, 5.5, 0.0136], [0.004, 0.2, 0.3, 0.005]]) {
    memes(blocBiseaute(w, h, d, r), boxUV(new RoundedBoxGeometry(w, h, d, 2, r)), `${w} × ${h} × ${d}`);
  }
});

test('deux blocs de suite ne partagent aucune donnée', () => {
  const a = blocBiseaute(1, 2, 3, 0.1), b = blocBiseaute(1, 2, 3, 0.1);
  a.attributes.normal.array.fill(9); a.attributes.position.array.fill(9);
  memes(b, blocBiseaute(1, 2, 3, 0.1), 'second bloc');
});

test('deplier rend toNonIndexed puis applyMatrix4, sans toucher la géométrie reçue', () => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(3, -1.2, 40), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 1.1, -2)), new THREE.Vector3().setScalar(0.7));
  for (const faire of [() => new THREE.CylinderGeometry(0.4, 0.6, 2, 14), () => new THREE.TorusGeometry(2, 0.1, 8, 20), () => new THREE.SphereGeometry(1, 16, 10).toNonIndexed()]) {
    const recue = faire(), attendue = faire();
    memes(deplier(recue, m), (attendue.index ? attendue.toNonIndexed() : attendue).applyMatrix4(m), attendue.type);
    memes(recue, faire(), 'géométrie reçue');
  }
});

test('les tubes d’un bus sont ceux de TubeGeometry sur sa courbe et sur la courbe relevée', () => {
  const pts = [[9, 0], [7, 1], [6, 4], [2, 7], [-3, 6.5], [-5, 2]].map(([x, z]) => new THREE.Vector3(x, 0.62, z));
  const courbe = (dy) => new THREE.CatmullRomCurve3(pts.map((p) => p.clone().setY(p.y + dy)), false, 'catmullrom', 0.05);
  const tubes = tubesAPlat(courbe(0), 12, [{ rayon: 0.2, pans: 8 }, { rayon: 0.06, pans: 5, dy: 0.16 }]);
  [[0, 0.2, 8], [0.16, 0.06, 5]].forEach(([dy, rayon, pans], i) => {
    const attendu = new THREE.TubeGeometry(courbe(dy), 12, rayon, pans, false);
    memes(tubes[i], attendu, `tube ${i}`);
    assert.deepEqual([...tubes[i].index.array], [...attendu.index.array]);
  });
});
