import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDemo } from '../demo/generate-demo.js';
import { profile, variants } from '../viewer/variants.js';

test('les appels externes priment sur le SQL et le nombre de méthodes', () => {
  const e = { kind: 'class', features: { externalCalls: 1, sql: 2, methods: 12 } };
  assert.equal(profile(e).key, 'class_api');
  e.features.externalCalls = 0;
  assert.equal(profile(e).key, 'class_sql');
  e.features.sql = 1;
  assert.equal(profile(e).key, 'class_complex');
});

test('une petite table relationnelle conserve la cuve en dernier recours', () => {
  const e = { kind: 'table', features: { columns: 17, foreignKeys: 2 } };
  assert.equal(profile(e).key, 'table_relations');
  assert.equal(profile(e).base, null);
  e.features.columns++;
  assert.equal(profile(e).base, 'table');
});

test('les vingt variantes sont accessibles sur les données de démo', () => {
  const found = new Set();
  for (let seed = 0; seed < 50; seed++) {
    for (const e of generateDemo({ seed }).elements) {
      const { key } = profile(e);
      if (key) found.add(key);
    }
  }
  assert.equal(found.size, 20);
  assert.deepEqual(found, new Set(variants));
});
