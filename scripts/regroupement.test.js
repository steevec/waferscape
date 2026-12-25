import './francais.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { nommerLots } from '../viewer/noms.js';
import { generateDemo } from '../demo/generate-demo.js';
import { liensDe, lignesDe, membresDe, vueDe } from '../viewer/fiche.js';
import { appliquer } from '../viewer/filtre.js';
import { chercher, indexer } from '../viewer/recherche.js';
import { layoutRadial } from '../viewer/layout.js';
import { liensDessines } from '../viewer/plafond.js';
import { AUTRES, BATIMENTS_MAX, MODULES_MAX, PETIT_MODULE, SECTEURS_MOYEN, regrouper } from '../viewer/regroupement.js';

// Un gros projet synthétique : un module racine énorme, quelques moyens, beaucoup de minuscules
// (la forme mesurée sur kanboard : 811 fichiers dans la racine, 57 modules de 3 fichiers ou moins).
function grosProjet() {
  const elements = [{ id: 'coeur', name: 'index', path: 'index.php', layer: 'interface', module: 'racine', kind: 'route', lines: 40, complexity: 0.3, features: {} }];
  const ajoute = (module, n, layer = 'server', kind = 'function') => {
    for (let i = 0; i < n; i++) {
      const id = `${module}/${layer}/${i}`;
      elements.push({ id, name: `f${i}.php`, path: `${module}/sous${i % 7}/f${i}.php`, layer, module, kind, lines: 10 + (i % 13), complexity: (i % 10) / 10, features: { functions: 1 + (i % 3) } });
    }
  };
  ajoute('racine', 800);
  ajoute('racine', 60, 'data', 'table');
  for (let m = 0; m < 12; m++) ajoute(`moyen${m}`, 40 + m * 5);
  for (let m = 0; m < 90; m++) ajoute(`petit${m}`, 1 + (m % 3));
  const links = [];
  for (let i = 1; i < elements.length; i++) {
    links.push({ from: elements[i].id, to: elements[(i * 7) % elements.length].id, kind: 'call' });
    links.push({ from: elements[i].id, to: elements[(i * 7) % elements.length].id, kind: 'call' }); // doublon voulu
  }
  return { format: 'waferscape/0', project: { name: 'gros' }, elements, links, modules: [], layers: [] };
}

test('un projet sous le seuil est rendu tel quel, même objet (la démo)', () => {
  const m = generateDemo();
  assert.equal(regrouper(m), m);
});

// Un projet moyen très découpé, comme un App Router de Next.js : un module par dossier de route.
function projetDecoupe(tailles) {
  const elements = [{ id: 'coeur', name: 'layout.tsx', path: 'app/layout.tsx', layer: 'interface', module: '*', kind: 'entry', lines: 30, complexity: 0.3, features: {} }];
  for (const [module, n] of Object.entries(tailles)) for (let i = 0; i < n; i++) {
    elements.push({ id: `${module}/${i}`, name: `f${i}.tsx`, path: `app/${module}/f${i}.tsx`, layer: i % 2 ? 'server' : 'front', module, kind: 'functions', lines: 40 + i, complexity: 0.4, features: {} });
  }
  const links = elements.slice(1).map((e) => ({ from: 'coeur', to: e.id, kind: 'import' }));
  return { format: 'waferscape/0', project: { name: 'decoupe' }, elements, links, modules: Object.keys(tailles), layers: ['interface', 'front', 'server'] };
}
const routes = (n, taille = 1) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['route' + i, taille]));

test('un projet moyen très découpé réunit ses petits modules, sans regrouper ses fichiers', () => {
  const m = projetDecoupe({ gros0: 90, gros1: 60, gros2: 40, ...routes(40) }), g = regrouper(m);
  assert.deepEqual(g.modules, ['gros0', 'gros1', 'gros2', AUTRES], 'aucun secteur d’un seul fichier');
  assert.deepEqual(g.elements.map((e) => e.id), m.elements.map((e) => e.id), 'un bâtiment par fichier, mêmes identifiants');
  assert.equal(g.links, m.links);
  assert.equal(g.regroupement, undefined, 'le titre n’annonce pas un regroupement');
  assert.equal(g.elements[0], m.elements[0], 'le cœur ne bouge pas');
  assert.ok(m.elements.every((e) => !e.moduleOrigine), 'le modèle d’origine est intact');
  const avant = layoutRadial(m), apres = layoutRadial(g);
  assert.equal(apres.ignores.length, 0);
  assert.equal(apres.sectors.length, 4);
  assert.ok(apres.Rmax < avant.Rmax && apres.R0 < avant.R0 / 2, `cœur ${avant.R0} → ${apres.R0}, disque ${avant.Rmax} → ${apres.Rmax}`);
});

test('les petits modules les plus fournis gardent leur secteur, jusqu’au plafond', () => {
  const g = regrouper(projetDecoupe({ gros: 60, ...routes(30, 3) }));
  assert.equal(g.modules.length, SECTEURS_MOYEN);
  assert.equal(g.modules.at(-1), AUTRES);
  // Rien que des modules d’un fichier : ils ne finissent pas tous dans un seul secteur.
  assert.equal(regrouper(projetDecoupe(routes(40))).modules.length, SECTEURS_MOYEN);
});

test('un vrai module garde son secteur, et un projet à peu de modules ne bouge pas', () => {
  const peu = projetDecoupe({ gros: 50, ...routes(SECTEURS_MOYEN - 1) });
  assert.equal(regrouper(peu), peu);
  const pleins = projetDecoupe(routes(40, PETIT_MODULE + 1));
  assert.equal(regrouper(pleins), pleins);
  // Quinze vrais modules et un seul petit de trop : le déplacer seul ne ferait que perdre son nom.
  const unDeTrop = projetDecoupe({ ...routes(SECTEURS_MOYEN, PETIT_MODULE + 1), seul: 1 });
  assert.equal(regrouper(unDeTrop), unDeTrop);
});

test('un fichier d’un petit module réuni se retrouve par la recherche, la fiche et le filtre', () => {
  const g = regrouper(projetDecoupe({ gros: 90, ...routes(40) }));
  const e = g.elements.find((x) => x.moduleOrigine);
  assert.equal(e.module, AUTRES);
  assert.ok(lignesDe(e).some(([k, v]) => k === 'Module d’origine' && v === e.moduleOrigine));
  assert.equal(vueDe(g, e.id).element.id, e.id);
  const trouve = chercher(indexer(g), e.path).resultats.find((r) => r.id === e.id);
  assert.equal(trouve.module, e.moduleOrigine);
  const { allume, garde } = appliquer(g, { type: 'module', valeur: AUTRES });
  assert.ok(allume(e) && !allume(g.elements.find((x) => x.module === 'gros')));
  assert.ok(garde({ from: 'coeur', to: e.id }));
});

test('un gros projet tient sous les plafonds de bâtiments et de secteurs', () => {
  const m = grosProjet();
  const g = regrouper(m);
  assert.ok(g.elements.length <= BATIMENTS_MAX, `${g.elements.length} bâtiments`);
  const secteurs = new Set(g.elements.map((e) => e.module));
  assert.ok(secteurs.size <= MODULES_MAX, `${secteurs.size} secteurs`);
  assert.ok(secteurs.has(AUTRES));
  assert.equal(g.elements[0].id, 'coeur', 'le cœur reste en tête, tel quel');
  assert.deepEqual(g.regroupement, { elements: m.elements.length, batiments: g.elements.length, regroupes: g.regroupement.regroupes, modules: 103, secteurs: secteurs.size });
  assert.equal(new Set(g.elements.map((e) => e.id)).size, g.elements.length, 'identifiants uniques');
  const L = layoutRadial(g);
  assert.equal(L.ignores.length, 0);
});

test('chaque fichier d’origine est porté par exactement un bâtiment', () => {
  const m = grosProjet();
  const g = regrouper(m);
  const vus = new Map();
  for (const e of g.elements) for (const id of e.membres ? e.membres.map((x) => x.id) : [e.id]) vus.set(id, (vus.get(id) || 0) + 1);
  for (const e of m.elements) assert.equal(vus.get(e.id), 1, e.id);
  assert.equal(vus.size, m.elements.length);
  for (const e of g.elements.filter((x) => x.membres)) {
    assert.equal(e.lines, e.membres.reduce((s, x) => s + x.lines, 0), 'lignes additionnées');
    assert.ok(new Set(e.membres.map((x) => m.elements.find((o) => o.id === x.id).layer)).size === 1, 'une seule couche par bâtiment');
  }
});

const noms = (chemins, batimentsMax, kind = 'class') => regrouper({ elements: chemins.map((path, i) => ({ id: 'e' + i, name: path.split('/').pop(), path, layer: 'server', module: 'm', kind, lines: 1 })), links: [] }, { seuil: 1, batimentsMax }).elements.map((e) => e.name);

test('deux bâtiments regroupés ne portent jamais le même nom', () => {
  const g = regrouper(grosProjet()), groupes = g.elements.filter((e) => e.membres);
  assert.ok(groupes.length > 100);
  assert.equal(new Set(groupes.map((e) => e.name)).size, groupes.length);
  assert.deepEqual(regrouper(grosProjet()).elements.map((e) => e.name), g.elements.map((e) => e.name), 'noms stables');
  const courts = nommerLots(g.elements);
  assert.equal(new Set(courts.values()).size, groupes.length, 'noms de la vue rapprochée tous différents');
  assert.ok([...courts.values()].every((nom) => / → | · \d+ (?:tables|files|fichiers)/.test(nom)), 'un lot se lit comme un lot');
});

test('un bâtiment regroupé dit son intervalle, ou son dossier parent quand le dossier a un homonyme', () => {
  assert.deepEqual(noms(['tests/a.js', 'tests/b.js'], 1), ['tests · 2 fichiers']);
  assert.deepEqual(noms(['tests/a.js', 'tests/b.js', 'tests/c/x.js', 'tests/d.js'], 2), ['tests · a → b', 'tests · c → d']);
  // Deux genres : deux lots, donc deux bâtiments, chacun dans son dossier « server ».
  const elements = ['app/server/a.js', 'app/server/b.js', 'lib/server/a.js', 'lib/server/b.js'].map((path, i) => ({ id: 'e' + i, name: path.slice(-4), path, layer: 'server', module: 'm', kind: i < 2 ? 'class' : 'functions', lines: 1 }));
  assert.deepEqual(regrouper({ elements, links: [] }, { seuil: 1, batimentsMax: 2 }).elements.map((e) => e.name), ['app/server · 2 fichiers', 'lib/server · 2 fichiers']);
  // Même dossier et même intervalle : le nombre de fichiers départage, puis un numéro.
  const memes = elements.map((e) => ({ ...e, path: e.path.replace('lib', 'app') }));
  memes.push(...elements.slice(0, 2).map((e) => ({ ...e, id: e.id + 'x', kind: 'model' })));
  assert.deepEqual(regrouper({ elements: memes, links: [] }, { seuil: 1, batimentsMax: 3 }).elements.map((e) => e.name), ['server · a → b', 'server · a → b · 2 fichiers', 'server · a → b (2)']);
});

test('des tables d’un même fichier SQL se disent par leur nom, dans l’ordre', () => {
  const elements = ['users', 'cards', 'tags', 'boards'].map((name) => ({ id: name, name, path: 'db/schema.sql', layer: 'database', module: 'm', kind: 'table', lines: 3 }));
  assert.deepEqual(regrouper({ elements, links: [] }, { seuil: 1, batimentsMax: 2 }).elements.map((e) => e.name), ['db · boards → cards', 'db · tags → users']);
});

test('un gros module reçoit de plus gros bâtiments qu’un petit', () => {
  const g = regrouper(grosProjet());
  const taille = (mod) => { const b = g.elements.filter((e) => e.module === mod && e.layer === 'server'); return b.reduce((s, e) => s + (e.membres?.length || 1), 0) / b.length; };
  assert.ok(taille('racine') > taille('moyen0'), `${taille('racine')} contre ${taille('moyen0')}`);
});

test('les liens sont reportés sur les bâtiments, sans auto-lien, doublons comptés dans n', () => {
  const m = grosProjet();
  const g = regrouper(m);
  const ids = new Set(g.elements.map((e) => e.id));
  const cles = new Set();
  let total = 0;
  for (const l of g.links) {
    assert.ok(ids.has(l.from) && ids.has(l.to), 'les deux bouts existent');
    assert.notEqual(l.from, l.to, 'pas d’auto-lien');
    const cle = l.from + '|' + l.to + '|' + l.kind;
    assert.ok(!cles.has(cle), 'pas de doublon'); cles.add(cle);
    assert.ok(l.n >= 1);
    total += l.n;
  }
  assert.ok(total <= m.links.length);
  assert.ok(g.links.length < m.links.length);
});

test('un fichier déplacé dans « autres modules » garde son module d’origine dans la fiche', () => {
  const g = regrouper(grosProjet());
  const seul = g.elements.find((e) => e.moduleOrigine && !e.membres);
  if (seul) assert.ok(lignesDe(seul).some(([k, v]) => k === 'Module d’origine' && v === seul.moduleOrigine));
  const groupe = g.elements.find((e) => e.module === AUTRES && e.membres);
  assert.ok(groupe, 'au moins un bâtiment regroupé dans « autres modules »');
  const { liste, reste } = membresDe(groupe);
  assert.equal(liste.length + reste, groupe.membres.length);
  assert.ok(liste.every((x) => /lignes · petit\d+$/.test(x.detail)), liste.map((x) => x.detail).join(', '));
  assert.ok(lignesDe(groupe).some(([k, v]) => k === 'Regroupe' && v === `${groupe.membres.length} fichiers`));
});

test('membresDe plafonne la liste et compte le reste', () => {
  const e = { kind: 'table', module: 'x', membres: Array.from({ length: 5 }, (_, i) => ({ id: 't' + i, name: 't' + i, lines: 3, module: 'x' })) };
  const { liste, reste } = membresDe(e, 2);
  assert.equal(liste.length, 2);
  assert.equal(reste, 3);
  assert.equal(liste[0].detail, '3 colonnes');
});

test('la fiche additionne le n des liens regroupés', () => {
  const model = { elements: [{ id: 'a' }, { id: 'b' }], links: [{ from: 'a', to: 'b', kind: 'call', n: 4 }, { from: 'a', to: 'b', kind: 'call' }] };
  assert.equal(liensDe(model, 'a').sortants[0].n, 5);
  assert.equal(liensDe(model, 'b').entrants[0].n, 5);
});

test('le plafond de liens se prend après le regroupement, et la fiche garde la liste entière', () => {
  const m = grosProjet(), tables = m.elements.filter((e) => e.kind === 'table');
  m.links.push(...tables.map((t, i) => ({ from: m.elements[i + 1].id, to: t.id, kind: 'sql' })));
  const entier = regrouper(m), total = entier.links.length;
  assert.ok(total < m.links.length);
  // Plus de liens entre fichiers que le plafond, mais pas plus de liaisons entre bâtiments : rien n'est coupé.
  const tient = regrouper({ ...m, maxLinks: total });
  assert.equal(liensDessines(tient), tient.links);
  // Au-delà : le plafond exact, des liens du modèle, et chaque nature servie malgré le poids des appels.
  const coupe = regrouper({ ...m, maxLinks: 40 }), dessines = liensDessines(coupe);
  assert.equal(dessines.length, 40);
  assert.ok(dessines.every((l) => coupe.links.includes(l)));
  assert.equal(dessines.filter((l) => l.kind === 'sql').length, Math.min(20, entier.links.filter((l) => l.kind === 'sql').length));
  assert.equal(coupe.links.length, total);
  for (const e of coupe.elements) assert.deepEqual(liensDe(coupe, e.id), liensDe(entier, e.id));
});

test('sans plafond dans le modèle (la démo), tous les liens sont dessinés', () => {
  const m = generateDemo();
  assert.equal(liensDessines(m), m.links);
});

test('imports mutuels entre bâtiments : un seul bus, le retour compté dans la fiche', () => {
  const elements = ['a1', 'a2', 'b1', 'b2'].map((id) => ({ id, name: id, kind: id[0] === 'a' ? 'class' : 'routes', module: 'm', layer: 'server' }));
  const links = [{ from: 'a1', to: 'b1', kind: 'include', back: 'load', backKind: 'import' }, { from: 'a1', to: 'b2', kind: 'include', back: 'deferred' }, { from: 'a2', to: 'b2', kind: 'include' }, { from: 'a1', to: 'a2', kind: 'import', back: 'load' }];
  const g = regrouper({ elements, links }, { seuil: 1, batimentsMax: 3 });
  assert.equal(g.links.length, 1);
  assert.deepEqual([g.links[0].n, g.links[0].retours], [3, { import: 1, include: 1 }]);
  const lus = (sens) => liensDe(g, g.links[0].from)[sens].map((l) => l.kind + ':' + l.n);
  assert.deepEqual([lus('sortants'), lus('entrants')], [['include:3'], ['import:1', 'include:1']]);
  assert.deepEqual(vueDe(g, 'b1').liens.sortants.map((l) => l.autre + ':' + l.kind), ['a1:import']);
});
