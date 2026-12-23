import './francais.js';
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

test('un fichier sans fonction prend la pièce du script, après les autres règles', () => {
  const e = { kind: 'functions', features: { functions: 10 } };
  assert.equal(profile(e).key, 'functions_many');
  e.features.functions = 1;
  assert.equal(profile(e).key, 'functions_light');
  e.features.functions = 0;
  assert.deepEqual(profile(e), { key: 'functions_script', base: 'functions', detail: 'fonctions · 0' });
  delete e.features.functions;
  assert.equal(profile(e).key, null, 'sans mesure, aucune règle ne se prononce');
});

test('une classe simple prend sa pièce en dernier recours', () => {
  const e = { kind: 'class', features: { methods: 5, sql: 1, externalCalls: 0 } };
  assert.equal(profile(e).key, 'class_plain');
  assert.equal(profile(e).base, 'class');
  e.features.sql = 2;
  assert.equal(profile(e).key, 'class_sql');
  e.features.sql = 1;
  e.features.methods = 12;
  assert.equal(profile(e).key, 'class_complex');
  delete e.features.methods;
  assert.equal(profile(e).key, null);
});

test('les vingt-deux variantes sont accessibles sur les données de démo', () => {
  const found = new Set();
  for (let seed = 0; seed < 50; seed++) {
    for (const e of generateDemo({ seed }).elements) {
      const { key } = profile(e);
      if (key) found.add(key);
    }
  }
  assert.equal(found.size, 22);
  assert.deepEqual(found, new Set(variants));
});

test("les fichiers sans fonction de la démo s'ajoutent sans décaler les autres identifiants", () => {
  const m = generateDemo();
  const scripts = m.elements.filter((e) => e.kind === 'functions' && e.features.functions === 0);
  assert.equal(scripts.length, 8);
  assert.ok(scripts.every((e) => e.layer === 'server' && profile(e).key === 'functions_script'));
  const autres = m.elements.filter((e) => e.kind !== 'functions' || e.features.functions > 0);
  assert.deepEqual(autres.map((e) => e.id), autres.map((e, i) => 'e' + i));
});
