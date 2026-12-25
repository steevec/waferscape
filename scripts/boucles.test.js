import assert from 'node:assert/strict';
import test from 'node:test';
import { boucles, lienDeBoucle } from '../viewer/boucles.js';
import { accorder, appliquer } from '../viewer/filtre.js';
import { regrouper } from '../viewer/regroupement.js';

// « ab bc » : a importe b, b importe c.
const liens = (texte, kind = 'import') => texte.split(' ').filter(Boolean).map(([from, to]) => ({ from, to, kind }));
const ville = (ids, links) => ({ elements: [...ids].map((id) => ({ id, kind: 'class', module: 'm', layer: 'server' })), links });
const groupes = (m) => [...new Set(boucles(m).values())].map((g) => g.join(''));

test('boucles : chaque groupe à part, dans l’ordre du modèle ; ce qui y mène ou en sort n’en est pas', () => {
  assert.deepEqual(groupes(ville('abcdefg', liens('ab bc ca xa da ae fg gf'))), ['abc', 'fg']);
  assert.deepEqual(groupes(ville('cba', liens('ab bc ca'))), ['cba']);
  assert.deepEqual(groupes(ville('abcde', liens('ab ba bc cd dc'))), ['ab', 'cd'], 'un lien d’une boucle à l’autre ne les unit pas');
  assert.deepEqual(groupes(ville('abc', liens('ab ba bc cb'))), ['abc'], 'deux cycles qui se touchent n’en font qu’un');
});

test('pas de boucle : chaîne, losange, lien vers soi, bout inconnu, modèle vide', () => {
  for (const l of ['ab bc cd', 'ab ac bd cd', 'aa', 'az za']) assert.equal(boucles(ville('abcd', liens(l))).size, 0, l);
  assert.equal(boucles({}).size, 0);
  assert.equal(boucles({ elements: [null, { id: 'a' }], links: [null] }).size, 0);
});

test('seuls les imports et les inclusions comptent', () => {
  assert.deepEqual(groupes(ville('ab', [...liens('ab'), ...liens('ba', 'include')])), ['ab']);
  for (const kind of ['http', 'call', 'path', 'sql', 'fk']) assert.equal(boucles(ville('ab', [...liens('ab'), ...liens('ba', kind)])).size, 0, kind);
});

test('imports différés : la boucle reste, mais pas au chargement ; un seul lien suffit pour deux fichiers', () => {
  const taille = (links, chargement) => boucles(ville('abc', links), chargement).size, differe = (l) => ({ ...l, deferred: true });
  const [ab, bc, ca] = liens('ab bc ca');
  assert.deepEqual([taille([ab, bc, ca]), taille([ab, bc, ca], true)], [3, 3]);
  assert.deepEqual([taille([ab, bc, differe(ca)]), taille([ab, bc, differe(ca)], true)], [3, 0]);
  assert.deepEqual([taille([{ ...ab, back: 'load' }]), taille([{ ...ab, back: 'load' }], true)], [2, 2]);
  assert.deepEqual([taille([{ ...ab, back: 'deferred' }]), taille([{ ...ab, back: 'deferred' }], true)], [2, 0]);
  assert.deepEqual([taille([differe({ ...ab, back: 'load' })]), taille([differe({ ...ab, back: 'load' })], true)], [2, 0]);
  const reduite = [{ ...ab, back: 'load' }, bc, differe(ca)];
  assert.deepEqual([taille(reduite), taille(reduite, true)], [3, 2]);
  assert.equal(taille([{ from: 'a', to: 'z', kind: 'import', back: 'load' }]), 0);
});

test('une chaîne de 50 000 fichiers ne déborde pas la pile', () => {
  const n = 50000, elements = Array.from({ length: n }, (_, id) => ({ id }));
  const links = elements.map(({ id }) => ({ from: id, to: (id + 1) % n, kind: 'import' }));
  assert.equal(boucles({ elements, links }).get(0).length, n);
  assert.equal(boucles({ elements, links: links.slice(0, -1) }).size, 0);
});

test('même résultat que la définition, sur des graphes tirés au hasard', () => {
  let graine = 7;
  const hasard = (n) => (graine = (graine * 1103515245 + 12345) % 2147483648) % n;
  for (let tour = 0; tour < 200; tour++) {
    const n = 2 + hasard(9), m = ville('abcdefghijk'.slice(0, n), Array.from({ length: hasard(2 * n + 1) }, () => ({ from: 'abcdefghijk'[hasard(n)], to: 'abcdefghijk'[hasard(n)], kind: 'import' })));
    const ids = m.elements.map((e) => e.id);
    const atteint = new Map(ids.map((id) => { const vus = new Set([id]); for (const x of vus) for (const l of m.links) if (l.from === x) vus.add(l.to); return [id, vus]; }));
    const b = boucles(m);
    for (const x of ids) assert.deepEqual(b.get(x) ?? [x], ids.filter((y) => atteint.get(x).has(y) && atteint.get(y).has(x)));
  }
});

const filtre = { type: 'boucles', valeur: null };
test('filtre : les fichiers des boucles et les seuls liens internes à une boucle', () => {
  const m = ville('abcdef', [...liens('ab ba bc cd dc ea ef'), ...liens('ab', 'call')]), f = appliquer(m, filtre);
  assert.deepEqual(m.elements.filter(f.allume).map((e) => e.id).join(''), 'abcd');
  assert.deepEqual(m.links.filter(f.garde).map((l) => l.from + l.to + l.kind), ['abimport', 'baimport', 'cdimport', 'dcimport']);
  assert.deepEqual([...accorder(m, filtre, new Set(['class']))], [], 'un genre masqué qui cachait tout se réaffiche');
  assert.equal(lienDeBoucle(boucles(m))({ from: 'e', to: 'f', kind: 'import' }), false);
});

test('regroupé : deux bâtiments qui se répondent sans boucle de fichiers restent éteints', () => {
  const el = (id, kind) => ({ id, kind, module: 'm', layer: 'server' });
  const elements = [el('a1', 'class'), el('a2', 'class'), el('b1', 'routes'), el('b2', 'routes'), el('c1', 'model'), el('c2', 'model')];
  const de = (links) => regrouper({ elements, links: links.map(([from, to]) => ({ from, to, kind: 'import' })) }, { seuil: 1, batimentsMax: 3 });
  const vus = (g) => { const f = appliquer(g, filtre); return [g.elements.filter(f.allume).map((e) => e.membres.map((m) => m.id).join('')), g.links.filter(f.garde).length]; };
  assert.deepEqual(vus(de([['a1', 'b1'], ['b2', 'a2']])), [[], 0]);
  assert.deepEqual(vus(de([['a1', 'b1'], ['b1', 'a1'], ['a2', 'c1'], ['c1', 'b2']])), [['a1a2', 'b1b2'], 2]);
  assert.deepEqual(vus(de([['a1', 'a2'], ['a2', 'a1'], ['a1', 'b1']])), [['a1a2'], 0], 'une boucle dans un seul bâtiment : aucun bus');
});
