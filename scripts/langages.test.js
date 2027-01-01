import assert from 'node:assert/strict';
import test from 'node:test';
import { EXTENSIONS, extraire } from '../analyzer/scan.js';
import { classer } from '../analyzer/classer.js';
import { chercher, indexer } from '../viewer/recherche.js';
import { lignesDe } from '../viewer/fiche.js';
import { accorder, appliquer } from '../viewer/filtre.js';
import { LANGAGES, fichiersEn, langagesDe, langagesDuProjet } from '../viewer/langages.js';
import { regrouper } from '../viewer/regroupement.js';

const el = (id, name, kind = 'functions') => ({ id, name, path: 'src/' + name, kind, module: 'm', layer: 'server' });
const model = {
  elements: [{ ...el('coeur', 'index.html', 'entry'), module: '*', layer: 'interface' }, el('a', 'a.py'), el('b', 'B.PY'), el('c', 'c.sh'), el('d', 'd.test.js', 'test'), { ...el('t', 'client', 'table'), path: 'src/a.py' }],
  links: [{ from: 'a', to: 'b', kind: 'import' }],
};

test('chaque extension lue par l’analyseur a son nom de langue, et aucune autre', () => {
  assert.deepEqual([...LANGAGES.keys()].sort(), Object.keys(EXTENSIONS).sort());
});

test('Twig et EJS : pages d’interface, noms distincts dans la légende et la recherche', () => {
  const elements = ['page.html.twig', 'page.ejs'].map((name, i) => {
    const langue = EXTENSIONS[name.split('.').at(-1)];
    const role = classer(name, langue, extraire(langue, '<main/>', name));
    assert.deepEqual(role, { layer: 'interface', kind: 'page' });
    return { ...el(String(i), name), ...role };
  });
  const ville = { elements, links: [] };
  assert.deepEqual([...langagesDuProjet(ville)], [['EJS', 1], ['Twig', 1]]);
  for (const [i, valeur] of ['Twig', 'EJS'].entries()) {
    assert.deepEqual(elements.filter(appliquer(ville, { type: 'langue', valeur }).allume), [elements[i]]);
    assert.deepEqual(chercher(indexer(ville), valeur).resultats.map(x => x.nom), [elements[i].name]);
  }
});

test('langue d’un fichier : par l’extension, sans casse ; une table ou un nom sans extension n’en a pas', () => {
  assert.deepEqual(['a.py', 'B.PY', 'x.test.tsx', 'Card.razor', 'Card.cs', '.bash'].map((n) => langagesDe(el('x', n))), [['Python'], ['Python'], ['TypeScript'], ['Razor'], ['C#'], ['Shell']]);
  for (const e of [el('t', 'ventes.sql', 'table'), el('x', 'Makefile'), el('x', 'a.constructor'), {}, null]) assert.deepEqual(langagesDe(e), []);
});

test('projet : du plus au moins fréquent, à égalité par nom, tables à part', () => {
  assert.deepEqual([...langagesDuProjet(model)], [['Python', 2], ['HTML', 1], ['JavaScript', 1], ['Shell', 1]]);
  assert.deepEqual([...langagesDuProjet({})], []);
});

test('filtre : les fichiers de la langue, sans bus ; un genre masqué qui les cacherait tous se réaffiche', () => {
  const vus = (valeur) => model.elements.filter(appliquer(model, { type: 'langue', valeur }).allume).map((e) => e.id).join();
  assert.equal(vus('Python'), 'a,b');
  assert.equal(vus('HTML'), 'coeur');
  assert.equal(appliquer(model, { type: 'langue', valeur: 'Python' }).garde(model.links[0]), false);
  assert.deepEqual([...accorder(model, { type: 'langue', valeur: 'JavaScript' }, new Set(['test', 'table']))], ['table']);
});

test('gros projet : compté par fichier, un bâtiment regroupé s’éclaire dès qu’il en contient un', () => {
  const m = regrouper({ elements: [el('a', 'a.py'), el('b', 'b.py'), el('c', 'c.sh'), el('d', 'd.js', 'class')], links: [] }, { seuil: 1, batimentsMax: 2 });
  const groupe = m.elements.find((e) => e.membres);
  assert.equal(groupe.membres.length, 3);
  assert.deepEqual([...langagesDuProjet(m)], [['Python', 2], ['JavaScript', 1], ['Shell', 1]]);
  assert.deepEqual([...fichiersEn(m, 'Shell')], ['c']);
  assert.deepEqual(m.elements.filter(appliquer(m, { type: 'langue', valeur: 'Shell' }).allume), [groupe]);
  assert.deepEqual(lignesDe(groupe).find(([k]) => k.startsWith('Langue')), ['Langues', 'Python, Shell']);
});

test('fiche : une ligne « Langue » après le genre, absente d’une table', () => {
  assert.deepEqual(lignesDe(el('a', 'a.py'))[2], ['Langue', 'Python']);
  assert.ok(!lignesDe(model.elements.at(-1)).some(([k]) => k.startsWith('Langue')));
});
