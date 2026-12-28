import './francais.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDemo } from '../demo/generate-demo.js';
import { choisirPiece } from '../viewer/kit.js';
import { gardePiece } from '../viewer/silhouettes.js';
import { profile, seconde, variants } from '../viewer/variants.js';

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

test('la démo et une table à deux clés étrangères couvrent les vingt-deux variantes', () => {
  const found = new Set();
  for (let seed = 0; seed < 50; seed++) {
    for (const e of generateDemo({ seed }).elements) {
      const { key } = profile(e);
      if (key) found.add(key);
    }
  }
  // La démo génère au plus une clé étrangère par table. La variante relationnelle en exige deux.
  assert.ok(!found.has('table_relations'));
  found.add(profile({ kind: 'table', features: { foreignKeys: 2 } }).key);
  assert.equal(found.size, 22);
  assert.deepEqual(new Set([...found, ...[...found].map(seconde).filter(Boolean)]), new Set(variants));
});

test('les dix pièces de référence sont accessibles sans évincer les repères procéduraux', () => {
  const parts = new Map(variants.map((key) => [key, key]));
  for (const [kind, features, cle, groupe] of [
    ['class', { methods: 12 }, 'class_complex', true],
    ['functions', { functions: 10 }, 'functions_many', true],
    ['class', { externalCalls: 1 }, 'class_api'],
    ['class', { methods: 2 }, 'class_plain'],
    ['model', { sql: 12 }, 'model_dense'],
    ['model', { sql: 1 }, 'model_light'],
    ['component', { dom: 3 }, 'component_dom'],
    ['test', { tests: 1 }, 'test_light'],
    ['routes', { routes: 1 }, 'routes_edge'],
  ]) {
    const visibles = new Set();
    for (let i = 0; i < 50; i++) {
      const e = { id: 'g' + i, kind, features };
      if (groupe) {
        assert.equal(gardePiece(e), false);
        e.membres = [{}, {}];
      }
      if (gardePiece(e)) visibles.add(choisirPiece(parts, e));
    }
    assert.ok(visibles.has(cle), cle);
    if (['class_plain', 'component_dom', 'test_light', 'routes_edge'].includes(cle)) {
      assert.ok(visibles.has(cle + '_b'), cle + '_b');
    }
  }
});

test('un profil répété tire sa pièce entre deux, toujours la même pour un même identifiant', () => {
  assert.equal(variants.filter((key) => seconde(key)).length, 9);
  const parts = new Map(variants.map((key) => [key, key]));
  const e = (i) => ({ id: 'e' + i, kind: 'functions', features: { functions: 3 } });
  // Seuls comptent les bâtiments qui montrent leur pièce : ce tirage-là ne doit pas biaiser l'autre.
  const montres = Array.from({ length: 2000 }, (_, i) => e(i)).filter(gardePiece);
  const tirees = montres.map((x) => choisirPiece(parts, x));
  assert.deepEqual(new Set(tirees), new Set(['functions_light', 'functions_light_b']));
  const part = tirees.filter((p) => p === 'functions_light_b').length / tirees.length;
  assert.ok(part > 0.44 && part < 0.56, `part de la seconde pièce : ${part}`);
  assert.deepEqual(montres.map((x) => choisirPiece(parts, x)), tirees);
});

test('sans seconde pièce, la première reste, puis celle du genre, puis aucune', () => {
  const e = Array.from({ length: 50 }, (_, i) => ({ id: 'e' + i, kind: 'class', features: { methods: 5 } }))
    .find((x) => choisirPiece(new Map([['class_plain_b', 'b']]), x));
  assert.ok(e, 'un élément qui tire la seconde pièce');
  assert.equal(choisirPiece(new Map([['class_plain', 'a'], ['class', 'genre']]), e), 'a');
  assert.equal(choisirPiece(new Map([['class', 'genre']]), e), 'genre');
  assert.equal(choisirPiece(new Map(), e), undefined);
  assert.equal(choisirPiece(undefined, e), undefined);
});

test("les fichiers sans fonction de la démo s'ajoutent sans décaler les autres identifiants", () => {
  const m = generateDemo();
  const scripts = m.elements.filter((e) => e.kind === 'functions' && e.features.functions === 0);
  assert.equal(scripts.length, 8);
  assert.ok(scripts.every((e) => e.layer === 'server' && profile(e).key === 'functions_script'));
  const autres = m.elements.filter((e) => e.kind !== 'functions' || e.features.functions > 0);
  assert.deepEqual(autres.map((e) => e.id), autres.map((e, i) => 'e' + i));
});
