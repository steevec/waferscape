import assert from 'node:assert/strict';
import test from 'node:test';
import { choisirDirection, coupe, degage, directionsEssayees, partVue, pointsDuCadre, releverRelief } from '../viewer/degagement.js';

const VUE = [3, 4, 0]; // à 53 degrés au-dessus du sol, depuis l'est
const NET = { corps: 1, trait: 1 }, CACHE = { corps: 0.2, trait: 0 };
const polaire = ([x, y, z]) => Math.acos(y / Math.hypot(x, y, z));

test('part vue : ce que le bâtiment se cache à lui-même ne compte pas', () => {
  assert.equal(partVue(['libre', 'voisin', 'soi', 'soi']), 0.5);
  assert.equal(partVue(['soi']), 1);
  assert.equal(partVue(['voisin']), 0);
});

// Un toit horizontal en deux triangles, comme le rendrait une géométrie de three.js.
const toit = (x0, x1, z0, z1, y) => {
  const s = [[x0, z0], [x1, z0], [x1, z1], [x0, z0], [x1, z1], [x0, z1]];
  return { index: null, attributes: { position: { count: 6, getX: (i) => s[i][0], getY: () => y, getZ: (i) => s[i][1] } } };
};

test('relief : une tour sur la moitié d’un socle ne cache que de son côté et sous son toit', () => {
  const min = [-4, 0, -4], max = [4, 10, 4];
  const volume = { min, max, relief: releverRelief([toit(-4, 4, -4, 4, 1), toit(0, 4, -4, 4, 10)], min, max) };
  assert.equal(volume.relief.hauteur(-2, 0), 1);
  assert.equal(volume.relief.hauteur(2, 0), 10);
  assert.ok(coupe(volume, [-6, 2, 0], [6, 2, 0]), 'la tour barre le passage');
  assert.ok(!coupe(volume, [-2, 2, -6], [-2, 2, 6]), 'au-dessus du socle, à côté de la tour');
  assert.ok(!coupe(volume, [-6, 2, 0], [6, 30, 0]), 'le segment passe au-dessus');
  assert.ok(!coupe(volume, [6, 2, 0], [20, 5, 0]), 'le bâtiment est derrière');
  assert.ok(!coupe(volume, [2, 10.05, 0], [6, 20, 0]), 'depuis son propre toit');
});

test('cadre : huit points, tous hors du socle', () => {
  const points = pointsDuCadre(2, 3, 0.3);
  assert.equal(points.length, 8);
  assert.ok(points.every(([x, z]) => Math.abs(x) > 2 || Math.abs(z) > 3));
});

test('une vue déjà dégagée ne bouge pas, et une seule mesure suffit', () => {
  let mesures = 0;
  const r = choisirDirection(VUE, () => { mesures++; return NET; });
  assert.equal(mesures, 1);
  assert.equal(r.ecart, 0);
  assert.deepEqual(r.direction, [0.6, 0.8, 0]);
});

test('les directions vont de la plus proche à la plus lointaine, sans s’abaisser ni tomber à pic', () => {
  for (const vue of [VUE, [1, 0.3, 1], [0.01, 1, 0]]) {
    const essais = directionsEssayees(vue);
    assert.equal(essais[0].ecart, 0);
    essais.forEach(({ direction, ecart }, i) => {
      assert.ok(Math.abs(Math.hypot(...direction) - 1) < 1e-9);
      assert.ok(i === 0 || ecart >= essais[i - 1].ecart);
      assert.ok(polaire(direction) <= polaire(vue) + 1e-9);
      assert.ok(polaire(direction) >= Math.min(0.35, polaire(vue)) - 1e-9);
    });
  }
});

test('masqué à l’est : la vue prend la direction dégagée la plus proche', () => {
  const mesurer = ([x, , z]) => (Math.abs(Math.atan2(z, x)) > 0.6 ? NET : CACHE);
  const r = choisirDirection(VUE, mesurer);
  assert.ok(r.degage);
  const plusProche = directionsEssayees(VUE).find((e) => mesurer(e.direction) === NET);
  assert.equal(r.ecart, plusProche.ecart);
});

test('masqué de partout : la meilleure vue, signalée comme insuffisante', () => {
  assert.equal(choisirDirection(VUE, () => CACHE).ecart, 0);
  const r = choisirDirection(VUE, ([, y]) => ({ corps: y > 0.85 ? 0.7 : 0.1, trait: 0 }));
  assert.ok(!r.degage && !degage(r.mesure));
  assert.ok(r.direction[1] > 0.85);
});
