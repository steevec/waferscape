// Quand la visionneuse redessine (viewer/cadence.js) : à chaque geste, moins souvent au repos,
// et seulement sur demande quand le système réduit les animations.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CADENCE_REPOS, REPOS_MS, fautDessiner } from '../viewer/cadence.js';

const base = { maintenant: 100000, dernierGeste: 0, derniereImage: 99999, demande: false, calme: false };
// Images dessinées en une seconde par un écran donné, avec un léger tremblement de l'horloge.
const parSeconde = (hz, plus = {}) => {
  let n = 0, derniereImage = 100000;
  for (let i = 1; i <= hz; i++) {
    const maintenant = 100000 + (i * 1000) / hz + (i % 2 ? 0.8 : -0.8);
    if (fautDessiner({ ...base, ...plus, maintenant, derniereImage })) { n++; derniereImage = maintenant; }
  }
  return n;
};

test('peu après un geste, chaque image est dessinée', () => {
  assert.equal(parSeconde(60, { dernierGeste: 100000 }), 60);
  assert.equal(parSeconde(144, { dernierGeste: 100000 }), 144);
});

test('sans geste, la cadence baisse, quel que soit l’écran', () => {
  for (const hz of [60, 75, 120, 144, 240]) {
    const n = parSeconde(hz);
    assert.ok(n >= CADENCE_REPOS - 2 && n <= CADENCE_REPOS + 2, `${hz} Hz : ${n} images`);
  }
  assert.equal(parSeconde(10), 10, 'une machine lente garde toutes ses images');
});

test('le repos commence après REPOS_MS, et un geste en sort aussitôt', () => {
  assert.equal(fautDessiner({ ...base, dernierGeste: base.maintenant - REPOS_MS + 1 }), true);
  assert.equal(fautDessiner({ ...base, dernierGeste: base.maintenant - REPOS_MS }), false);
  assert.equal(fautDessiner({ ...base, dernierGeste: base.maintenant }), true);
});

test('une demande redessine toujours, même au repos ou animations réduites', () => {
  assert.equal(fautDessiner({ ...base, demande: true }), true);
  assert.equal(fautDessiner({ ...base, demande: true, calme: true }), true);
});

test('animations réduites : rien ne se redessine sans demande, geste ou non', () => {
  assert.equal(parSeconde(60, { calme: true }), 0);
  assert.equal(parSeconde(60, { calme: true, dernierGeste: 100000 }), 0);
});
