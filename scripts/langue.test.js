import assert from 'node:assert/strict';
import test from 'node:test';

// Charger les modules dans la langue de repli, quelle que soit celle de la machine.
process.env.LC_MESSAGES = 'de-DE';
const { langue, langueDe } = await import('../viewer/langue.js');
const { lignesDe, NOMS_LIEN, traitsDe } = await import('../viewer/fiche.js');
const { profile } = await import('../viewer/variants.js');
const { regrouper } = await import('../viewer/regroupement.js');

test('français régional ou anglais par défaut', () => {
  for (const locale of ['fr', 'fr-CA', 'FR_be.UTF-8']) assert.equal(langueDe(locale), 'fr');
  for (const locale of ['en', 'frank', 'de-DE', undefined]) assert.equal(langueDe(locale), 'en');
  assert.equal(langue, 'en');
});

test('fiche, variantes et groupes en anglais sans traduire les noms du projet', () => {
  const fichier = { kind: 'class', layer: 'server', module: 'Équipe', lines: 1200, complexity: 0.32, features: { methods: 13 } };
  assert.deepEqual(lignesDe(fichier), [['Layer', 'Server'], ['Kind', 'Class'], ['Module', 'Équipe'], ['Lines', '1,200'], ['Complexity', '32%']]);
  assert.deepEqual(NOMS_LIEN.import, ['Imports', 'Imported by']);
  assert.equal(profile(fichier).detail, 'methods · 13');
  const elements = ['a', 'b'].map((id) => ({ ...fichier, id }));
  const groupe = regrouper({ elements, links: [] }, { seuil: 1, batimentsMax: 1 }).elements[0];
  assert.equal(groupe.name, '2 files');
  assert.deepEqual(traitsDe({ features: { scripts: 1, sql: 1, methods: 2 } }), ['1 script', '1 SQL query', '2 methods']);
});
