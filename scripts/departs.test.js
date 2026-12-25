import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDemo } from '../demo/generate-demo.js';
import { departs } from '../viewer/departs.js';
import { vueDe } from '../viewer/fiche.js';
import { regrouper } from '../viewer/regroupement.js';

const el = (id, extra = {}) => ({ id, name: id + '.js', path: 'src/' + id + '.js', kind: 'class', layer: 'server', module: 'm', lines: 10, complexity: 0.1, ...extra });
const lien = (from, to, kind = 'import') => ({ from, to, kind });
const lu = (liste) => liste.map((f) => f.id + f.valeur).join(' ');

test('chaque classement suit sa mesure, du plus fort au plus faible, et s’arrête à cinq', () => {
  const elements = [...'abcdefg'].map((id, i) => el(id, { lines: 100 + i, complexity: (9 - i) / 10 }));
  const d = departs({ elements, links: [lien('a', 'g'), lien('b', 'g'), lien('a', 'c')] });
  assert.equal(lu(d.utilises), 'g2 c1');
  assert.equal(lu(d.complexes), 'a0.9 b0.8 c0.7 d0.6 e0.5');
  assert.equal(lu(d.longs), 'g106 f105 e104 d103 c102');
  assert.deepEqual(d.utilises[0], { id: 'g', nom: 'g.js', chemin: 'src/g.js', valeur: 2 });
});

test('à égalité, l’ordre des chemins, quel que soit celui du modèle', () => {
  for (const ids of ['cab', 'bca']) assert.equal(lu(departs({ elements: [...ids].map((id) => el(id)), links: [] }).longs), 'a10 b10 c10');
});

test('utilisés : des fichiers distincts, sans compter un lien vers soi ou un bout inconnu', () => {
  const links = [lien('a', 'b'), lien('a', 'b'), lien('a', 'b', 'http'), lien('b', 'b'), lien('z', 'b'), lien('a', 'z'), null];
  assert.equal(lu(departs({ elements: [el('a'), el('b')], links }).utilises), 'b1');
});

test('tests et tables écartés, même au cœur de la ville ; un test compte parmi ceux qui utilisent', () => {
  const elements = [el('a'), el('t', { kind: 'test', lines: 999 }), el('c', { kind: 'entry', role: { kind: 'test' }, lines: 999 }), el('b', { kind: 'table', lines: 999 })];
  const d = departs({ elements, links: [lien('t', 'a'), lien('a', 'b', 'sql')] });
  assert.equal(lu(d.utilises), 'a1');
  assert.equal(lu(d.longs), 'a10');
});

test('sans lien, sans mesure ou sans fichier : la liste est vide', () => {
  const vide = { utilises: [], modifies: [], complexes: [], longs: [] };
  assert.deepEqual(departs({ elements: [el('a', { lines: undefined, complexity: 0 }), null] }), vide);
  for (const m of [undefined, {}, { elements: [], links: [] }]) assert.deepEqual(departs(m), vide);
});

test('modifiés : par nombre de commits, hors tests ; un fichier sans historique n’y est pas', () => {
  const elements = [el('a', { commits: 2 }), el('b', { commits: 12 }), el('c'), el('t', { kind: 'test', commits: 99 })];
  assert.equal(lu(departs({ elements, links: [] }).modifies), 'b12 a2');
});

test('projet regroupé : ses fichiers, avec les chiffres de leur fiche', () => {
  const model = generateDemo(), groupe = regrouper(generateDemo(), { seuil: 40 });
  assert.ok(groupe.origine, 'la démonstration est bien regroupée');
  assert.deepEqual(departs(groupe), departs(model));
  const d = departs(groupe);
  for (const f of d.utilises) assert.equal(f.valeur, vueDe(groupe, f.id).liens.entrants.length, f.nom);
  for (const f of d.complexes) assert.equal(f.valeur, vueDe(groupe, f.id).element.complexity, f.nom);
  for (const f of d.longs) assert.equal(f.valeur, vueDe(groupe, f.id).element.lines, f.nom);
});

test('deux fichiers qui s’importent l’un l’autre s’utilisent tous les deux', () => {
  assert.equal(departs({ elements: [el('a'), el('b')], links: [{ ...lien('a', 'b', 'import'), back: 'load' }] }).utilises.length, 2);
});
