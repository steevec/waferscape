// Trait de rappel d'un nom de module (viewer/city.js) : absent quand le nom touche son bord, sinon tendu de
// l'ancrage du secteur jusqu'au contour arrondi du nom.
import assert from 'node:assert/strict';
import test from 'node:test';
import { traitDeRappel } from '../viewer/city.js';

const nom = { x: 100, y: 100, l: 80, h: 20 };

test('un nom posé sur son bord, ou tout contre, n’a pas de trait', () => {
  assert.equal(traitDeRappel(140, 110, nom), null);
  assert.equal(traitDeRappel(140, 125, nom), null);
});

test('un nom écarté est relié à son ancrage, au-dessus, au-dessous ou de côté', () => {
  assert.deepEqual(traitDeRappel(140, 60, nom), [140, 60, 140, 100]);
  assert.deepEqual(traitDeRappel(140, 200, nom), [140, 200, 140, 120]);
  assert.deepEqual(traitDeRappel(40, 110, nom), [40, 110, 100, 110]);
});

test('de biais, le trait s’arrête sur l’arrondi du nom', () => {
  const [ax, ay, x, y] = traitDeRappel(210, 150, nom);
  assert.deepEqual([ax, ay], [210, 150]);
  assert.ok(Math.abs(Math.hypot(x - 170, y - 110) - 10) < 1e-9);
});
