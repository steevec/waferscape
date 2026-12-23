// Silhouettes procédurales (viewer/silhouettes.js) : ce que voit quiconque n'a pas les pièces 3D.
// Chacune tient dans sa parcelle, pose sur le sol, reste légère, et chaque genre tire toutes les siennes.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { REPERES, SILHOUETTES, choisirSilhouette, gardePiece, coque } from '../viewer/silhouettes.js';
import { buildElement } from '../viewer/kit.js';

const TRIANGLES_MAX = 12000;
function matieres() {
  const fait = {}, M = { parts: new Map() };
  for (const nom of ['ceramic', 'rempart', 'gunmetal', 'circuit', 'deep', 'glass', 'metal', 'chrome', 'smooth', 'light', 'dark']) M[nom] = () => (fait[nom] ??= { nom });
  return M;
}
const element = (kind, id, champs = {}) => ({ id, name: id, layer: 'server', module: 'm', kind, lines: 300, complexity: 0.4, features: {}, ...champs });
// Un identifiant par silhouette du genre : le tirage dépend du seul identifiant.
function identifiants(kind) {
  const vus = new Map();
  for (let i = 0; i < 400 && vus.size < SILHOUETTES[kind].length; i++) {
    const id = `${kind}-${i}`, s = choisirSilhouette(element(kind, id));
    if (!vus.has(s)) vus.set(s, id);
  }
  return vus;
}
function mesurer(groupe) {
  let triangles = 0;
  groupe.updateMatrixWorld(true);
  groupe.traverse((o) => { if (o.isMesh) triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  return { triangles, boite: new THREE.Box3().setFromObject(groupe) };
}

for (const kind of Object.keys(SILHOUETTES)) {
  test(`${kind} : toutes ses silhouettes sortent, tiennent dans la parcelle et restent légères`, () => {
    const vus = identifiants(kind);
    assert.equal(vus.size, SILHOUETTES[kind].length, 'chaque silhouette est tirée');
    for (const [silhouette, id] of vus) {
      const nom = silhouette?.name || 'origine';
      for (const [lines, complexity, features] of [[5, 0, {}], [300, 0.4, { functions: 6, methods: 6, routes: 6, tests: 6, columns: 6 }], [9000, 1, { functions: 90, methods: 90, routes: 90, tests: 90, columns: 90 }]]) {
        for (const [s, cote] of [[1.2, 1], [3.4, -1]]) {
          const g = buildElement(matieres(), element(kind, id, { lines, complexity, features }), s, cote), { triangles, boite } = mesurer(g);
          const cas = `${nom}, ${lines} lignes, côté ${s}`;
          assert.ok([...boite.min.toArray(), ...boite.max.toArray()].every(Number.isFinite), `${cas} : géométrie finie`);
          assert.ok(boite.min.y > -0.05 && boite.min.y < 0.05, `${cas} : posé au sol (${boite.min.y})`);
          if (silhouette) for (const v of [-boite.min.x, boite.max.x, -boite.min.z, boite.max.z]) assert.ok(v <= s * 0.56 + 0.15, `${cas} : dans la parcelle (${v})`);
          assert.ok(triangles <= TRIANGLES_MAX, `${cas} : ${triangles} triangles`);
        }
      }
    }
  });
}

for (const [kind, [trait, seuil, forme]] of Object.entries(REPERES)) {
  test(`${kind} : le repère dépend de ${trait}, même avec les pièces 3D`, () => {
    const fichier = (id, n) => element(kind, id, { features: { [trait]: n } });
    assert.notEqual(choisirSilhouette(fichier('a', seuil - 1)), forme);
    for (const [id, n] of [['a', seuil], ['b', 90]]) {
      const e = fichier(id, n);
      assert.equal(choisirSilhouette(e), forme);
      assert.equal(gardePiece(e), false);
      const { triangles, boite } = mesurer(buildElement(matieres(), e, 3));
      assert.ok(triangles <= TRIANGLES_MAX);
      assert.ok(boite.min.y >= -0.01 && boite.min.y < 0.01);
      assert.ok(Math.max(-boite.min.x, -boite.min.z, boite.max.x, boite.max.z) <= 1.83);
    }
  });
}

test('un bâtiment regroupé se juge sur la moyenne par fichier, pas sur la somme', () => {
  for (const [kind, [trait, seuil, forme]] of Object.entries(REPERES)) {
    const groupe = (somme) => element(kind, 'groupe', { features: { [trait]: somme }, membres: [{}, {}, {}, {}] });
    assert.notEqual(choisirSilhouette(groupe(4 * seuil - 1)), forme, kind);
    assert.equal(choisirSilhouette(groupe(4 * seuil)), forme, kind);
  }
});

test('le même élément donne toujours le même bâtiment', () => {
  const e = element('class', 'src/Panier.php');
  assert.equal(choisirSilhouette(e), choisirSilhouette({ ...e }));
  assert.deepEqual(mesurer(buildElement(matieres(), e, 2)), mesurer(buildElement(matieres(), e, 2)));
});

test('avec les pièces 3D, une part des bâtiments prend sa silhouette, jamais un bâtiment sans silhouette', () => {
  let silhouettes = 0;
  for (let i = 0; i < 800; i++) {
    const e = element('class', 'c' + i);
    if (gardePiece(e)) continue;
    silhouettes++;
    assert.ok(choisirSilhouette(e), 'une silhouette existe');
  }
  assert.ok(silhouettes > 240 && silhouettes < 360, `${silhouettes} sur 800`);
});

// Une coque retournée laisse voir au travers : les lames de la torsade disparaissaient ainsi.
test('coque : faces tournées vers l’extérieur quel que soit le sens de parcours', () => {
  const volume = (g) => {
    const p = g.toNonIndexed().getAttribute('position').array; let v = 0;
    for (let i = 0; i < p.length; i += 9) {
      const [a, b, c, d, e, f, x, y, z] = p.slice(i, i + 9);
      v += (a * (e * z - f * y) + b * (f * x - d * z) + c * (d * y - e * x)) / 6;
    }
    return v;
  };
  for (const [nom, forme] of Object.entries({
    'angle puis hauteur': (t, u) => [1, t, u], 'angle inversé': (t, u) => [1, -t, u], 'hauteur puis angle': (t, u) => [1, u, t],
  })) {
    const v = volume(coque(forme, 0.1));
    // Volume exact 0,095 ; la face cachée, d'un seul segment, l'augmente. Une coque retournée le rend négatif.
    assert.ok(v > 0.09 && v < 0.15, `${nom} : volume ${v}`);
  }
});
