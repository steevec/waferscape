// Éclat des liens d'import : ils baissent quand ils dominent, jamais les autres natures de lien.
import test from 'node:test';
import assert from 'node:assert/strict';
import { poserEclat } from '../viewer/eclat.js';
import { ACCENT, LINK_COLOR } from '../viewer/materials.js';

const bus = (n, kind, refs = 1) => Array.from({ length: n }, () => ({ kind, refs }));

test('les imports minoritaires ou peu nombreux gardent leur pleine lumière', () => {
  for (const flux of [[...bus(40, 'import'), ...bus(170, 'call', 5)], bus(20, 'import'), []]) {
    assert.ok(poserEclat(flux).every((f) => f.eclat === 1));
  }
});

test('les imports dominants baissent, sauf le bus le plus chargé et les autres liens', () => {
  const flux = poserEclat([...bus(300, 'import'), ...bus(1, 'import', 12), ...bus(3, 'sql')]);
  assert.equal(flux[0].eclat, 0.25);
  assert.equal(flux[300].eclat, 1);
  assert.ok(flux.slice(301).every((f) => f.eclat === 1));
});

test('des imports tous égaux baissent ensemble, à cadence moyenne', () => {
  const flux = poserEclat(bus(300, 'import'));
  assert.ok(flux.every((f) => f.eclat === 0.25 && f.activite === 0.5));
});

test('un lien d’import se distingue du genre Tests : teinte franchement bleue', () => {
  const teinte = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    return 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  };
  assert.ok(teinte(LINK_COLOR.import) - teinte(ACCENT.test) >= 30);
});
