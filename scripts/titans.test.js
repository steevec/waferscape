// Titans (viewer/titans.js, élection dans viewer/layout.js) : le plus gros élément de chaque genre prend
// l'architecture d'un composant d'ordinateur du futur, sur une parcelle agrandie.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { TITANS } from '../viewer/titans.js';
import { GENRES_TITANS, elireTitans, layoutRadial } from '../viewer/layout.js';
import { Builder, buildCore, buildElement } from '../viewer/kit.js';
import { processeur } from '../viewer/processeur.js';
import { annexesDe, developper } from '../viewer/annexes.js';
import { generateDemo } from '../demo/generate-demo.js';

const fait = {}, M = { parts: new Map() };
for (const nom of ['ceramic', 'rempart', 'gunmetal', 'circuit', 'deep', 'glass', 'metal', 'chrome', 'smooth', 'light', 'dark']) M[nom] = () => (fait[nom] ??= { nom });
const element = (kind, champs = {}) => ({ id: kind + '-t', name: 't', layer: 'server', module: 'm', kind, lines: 900, complexity: 0.6, features: {}, ...champs });
function mesurer(groupe) {
  let triangles = 0;
  groupe.updateMatrixWorld(true);
  groupe.traverse((o) => { if (o.isMesh) triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  return { triangles, boite: new THREE.Box3().setFromObject(groupe, true) };
}

test('chaque genre éligible a son architecture', () => {
  assert.deepEqual(Object.keys(TITANS).sort(), [...GENRES_TITANS].sort());
});

for (const kind of GENRES_TITANS) {
  test(`titan ${kind} : tient dans sa parcelle, même quand ses anneaux tournent, et reste léger`, () => {
    const riche = { methods: 90, functions: 90, routes: 90, tests: 90, columns: 90, foreignKeys: 9, rows: 1e6, events: 90, sql: 90 };
    for (const [lines, complexity, features] of [[5, 0, {}], [900, 0.6, { methods: 12, functions: 12, routes: 12, tests: 20, columns: 12, events: 12, sql: 12 }], [20000, 1, riche]]) {
      for (const [s, cote] of [[7, 1], [14, -1]]) {
        const g = buildElement(M, element(kind, { lines, complexity, features }), s, cote, true, true), cas = `${lines} lignes, côté ${s}`;
        for (const angle of [0, 0.8, 2.1]) {
          for (const ro of g.userData.rotors || []) ro.obj.rotation[ro.ax] = angle;
          const { triangles, boite } = mesurer(g);
          assert.ok([...boite.min.toArray(), ...boite.max.toArray()].every(Number.isFinite), `${cas} : géométrie finie`);
          assert.ok(boite.min.y > -0.05 && boite.min.y < 0.05, `${cas} : posé au sol (${boite.min.y})`);
          for (const v of [-boite.min.x, boite.max.x, -boite.min.z, boite.max.z]) assert.ok(v <= s * 0.56 + 0.15, `${cas} : dans la parcelle (${v})`);
          assert.ok(triangles <= 30000, `${cas} : ${triangles} triangles`);
        }
      }
    }
  });

  test(`titan ${kind} : aucun équipement réclamé par le code ne disparaît`, () => {
    for (const e of generateDemo({ seed: 7 }).elements.filter((x) => x.kind === kind)) {
      const demande = annexesDe(e);
      const attendu = Math.min(7, developper(demande.filter((a) => a.lieu === 'cour')).length) + Math.min(4, developper(demande.filter((a) => a.lieu === 'toit')).length);
      assert.equal((buildElement(M, e, 9, 1, true, true).userData.annexes || []).length, attendu, e.id);
    }
  });
}

test('élection : le plus gros de chaque genre, à partir de quatre éléments, sans dépendre de l’ordre', () => {
  const lot = [300, 900, 500, 900].map((lines, i) => element('class', { id: 'c' + i, lines }));
  assert.deepEqual([...elireTitans(lot)].map((e) => e.id), ['c1']);
  assert.deepEqual([...elireTitans([...lot].reverse())].map((e) => e.id), ['c1']);
  assert.equal(elireTitans(lot.slice(1)).size, 0, 'trois classes : aucune ne se détache');
  const tables = [10, 5000, 20, 30].map((rows, i) => element('table', { id: 't' + i, lines: 8, features: { columns: 8, rows } }));
  assert.deepEqual([...elireTitans(tables)].map((e) => e.id), ['t1'], 'à nombre de colonnes égal, la plus remplie');
});

test('la démo a un titan par genre, plus large que ses pareils', () => {
  const titans = layoutRadial(generateDemo()).placed.filter((p) => p.titan);
  assert.deepEqual(titans.map((p) => p.e.kind).sort(), [...GENRES_TITANS].sort());
  for (const p of titans) assert.ok(p.s >= 7, `${p.e.kind} : ${p.s}`);
});

test('le processeur monumental reste au-dessus du cœur, à toutes les tailles', () => {
  for (const R of [13, 17.5, 60, 164]) {
    const g = buildCore(M, { id: 'coeur', kind: 'entry', complexity: 0.8 }, R), { boite } = mesurer(g);
    assert.ok(Math.max(-boite.min.x, boite.max.x, -boite.min.z, boite.max.z) <= R * 1.12, `R ${R} : ${boite.max.x}`);
    assert.ok(boite.max.y > R * 1.5 && boite.max.y < R * 2.6, `R ${R} : hauteur ${boite.max.y}`);
  }
  const pieces = [new Builder()];
  processeur(pieces[0], M, '#fff', 17.5, 0.8, 7.5, () => { pieces.push(new Builder()); return pieces.at(-1); });
  const triangles = pieces.reduce((n, b) => n + mesurer(b.build(null)).triangles, 0);
  assert.ok(triangles < 20000, `${triangles} triangles`);
});
