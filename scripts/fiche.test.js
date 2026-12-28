import './francais.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDemo } from '../demo/generate-demo.js';
import { COUCHES, NOMS, NOMS_LIEN, adresseEditeur, adressesDe, batimentDe, boucleDe, fichierDe, lignesDe, liensDe, membresDe, rangerLiens, traitsDe, vueDe } from '../viewer/fiche.js';
import { regrouper } from '../viewer/regroupement.js';

const element = (m, nom) => m.elements.find((e) => e.name === nom);

test('la démo couvre les dix genres et les cinq couches', () => {
  const m = generateDemo();
  for (const e of m.elements) {
    assert.ok(NOMS[e.kind], `genre sans nom : ${e.kind}`);
    assert.ok(COUCHES[e.layer], `couche sans nom : ${e.layer}`);
  }
  for (const l of m.links) assert.equal(NOMS_LIEN[l.kind].length, 2, `lien sans nom : ${l.kind}`);
});

test('chaque table de la démo indique ses clés étrangères sortantes, y compris quand il n’y en a aucune', () => {
  for (const seed of [0, 7, 42]) {
    const { elements, links } = generateDemo({ seed });
    const tables = elements.filter((e) => e.kind === 'table');
    const fk = links.filter((l) => l.kind === 'fk');
    assert.ok(fk.length > 0 && fk.length < tables.length);
    for (const table of tables) {
      const n = fk.filter((l) => l.from === table.id).length;
      const contexte = `graine ${seed}, ${table.id} (${table.name})`;
      assert.equal(table.features.foreignKeys, n, contexte);
      assert.deepEqual(traitsDe(table).filter((t) => t.includes('clé')), n ? [`${n} ${n === 1 ? 'clé étrangère' : 'clés étrangères'}`] : [], contexte);
    }
  }
});

test('chaque lien de la démo est compté une fois à chaque bout', () => {
  const m = generateDemo();
  const attends = new Map(m.elements.map((e) => [e.id, { entrants: 0, sortants: 0 }]));
  for (const l of m.links) { attends.get(l.from).sortants++; attends.get(l.to).entrants++; }
  for (const e of m.elements) {
    const { entrants, sortants } = liensDe(m, e.id);
    assert.equal(entrants.reduce((n, g) => n + g.n, 0), attends.get(e.id).entrants, `entrants de ${e.name}`);
    assert.equal(sortants.reduce((n, g) => n + g.n, 0), attends.get(e.id).sortants, `sortants de ${e.name}`);
    for (const g of [...entrants, ...sortants]) assert.notEqual(g.autre, e.id);
  }
  // Le cœur n'est lié qu'à l'entrée : rien ne sort d'un bâtiment vers l'interface.
  assert.equal(liensDe(m, element(m, 'index.html').id).entrants.length, 0);
});

test('deux liens identiques entre deux mêmes éléments ne font qu’une ligne, comptée', () => {
  const m = { elements: [{ id: 'a', name: 'a.php' }, { id: 'b', name: 'b.php' }], links: [
    { from: 'a', to: 'b', kind: 'call' }, { from: 'a', to: 'b', kind: 'call' }, { from: 'a', to: 'b', kind: 'sql' }, { from: 'a', to: 'b', kind: 'call' },
  ] };
  assert.deepEqual(liensDe(m, 'a'), { sortants: [{ sens: 'sortant', kind: 'call', autre: 'b', n: 3 }, { sens: 'sortant', kind: 'sql', autre: 'b', n: 1 }], entrants: [] });
  assert.deepEqual(liensDe(m, 'b').entrants.map((g) => [g.autre, g.kind, g.n]), [['a', 'call', 3], ['a', 'sql', 1]]);
});

test('un lien vers un élément absent du modèle est ignoré', () => {
  const m = { elements: [{ id: 'a', name: 'a.php' }], links: [{ from: 'a', to: 'fantome', kind: 'import' }, { from: 'zombie', to: 'a', kind: 'import' }] };
  assert.deepEqual(liensDe(m, 'a'), { sortants: [], entrants: [] });
  assert.deepEqual(liensDe({ elements: [] }, 'a'), { sortants: [], entrants: [] });
});

test('les liens sont triés par nom de l’autre bout, puis par genre', () => {
  const m = { elements: ['zeta', 'beta', 'alpha'].map((id) => ({ id, name: id + '.js' })), links: [
    { from: 'x', to: 'zeta', kind: 'import' }, { from: 'x', to: 'beta', kind: 'call' }, { from: 'x', to: 'beta', kind: 'http' }, { from: 'x', to: 'alpha', kind: 'import' },
  ] };
  assert.deepEqual(liensDe(m, 'x').sortants.map((g) => `${g.autre}:${g.kind}`), ['alpha:import', 'beta:call', 'beta:http', 'zeta:import']);
});

test('les lignes de description suivent l’élément, table ou fichier', () => {
  const fichier = { id: 'e1', name: 'a.php', kind: 'routes', layer: 'server', module: 'catalog', lines: 120, complexity: 0.456 };
  assert.deepEqual(lignesDe(fichier), [['Couche', 'Serveur'], ['Genre', 'Routes / API'], ['Langue', 'PHP'], ['Module', 'catalog'], ['Lignes', '120'], ['Complexité', '46 %']]);
  assert.deepEqual(lignesDe({ kind: 'table', layer: 'database', module: 'catalog', lines: 12, complexity: 0.375 }), [['Couche', 'Base de données'], ['Genre', 'Table de base'], ['Module', 'catalog'], ['Colonnes', '12'], ['Complexité', '38 %']]);
  // Le cœur n'a pas de module ; un élément incomplet ne montre pas « undefined ».
  assert.deepEqual(lignesDe({ kind: 'entry', layer: 'interface', module: '*' }), [['Couche', 'Interface'], ['Genre', 'Interface (cœur)']]);
  // Un serveur placé au cœur se lit comme un serveur, avec la mention de sa place.
  assert.deepEqual(lignesDe({ kind: 'entry', layer: 'interface', role: { layer: 'server', kind: 'routes' }, module: 'app' }), [['Couche', 'Serveur'], ['Genre', 'Routes / API (au cœur de la ville)'], ['Module', 'app']]);
  // Un genre et une couche hors du modèle (projet réglé par .waferscape.json) se lisent tels quels.
  assert.deepEqual(lignesDe({ kind: 'shader', layer: 'gpu' }), [['Couche', 'gpu'], ['Genre', 'shader']]);
});

test('les traits se lisent en français, les clés inconnues et les valeurs nulles ne s’affichent pas', () => {
  const e = { kind: 'class', features: { methods: 12000, sql: 0, externalCalls: 3, colonnesBizarres: 4, dom: undefined } };
  // Séparateur des milliers de la locale française : une espace fine insécable (U+202F).
  const attendus = ['12' + String.fromCharCode(0x202F) + '000 méthodes', '3 appels externes'];
  assert.deepEqual(traitsDe(e), attendus);
  assert.deepEqual(traitsDe({ kind: 'page' }), []);
  // Accord : un seul trait se dit au singulier.
  assert.deepEqual(traitsDe({ kind: 'page', features: { scripts: 1, fetch: 1, foreignKeys: 1, events: 2 } }), ['1 script', '1 appel réseau', '1 clé étrangère', '2 événements']);
  assert.deepEqual(membresDe({ kind: 'page', membres: [{ id: 'a', lines: 1 }, { id: 'b', lines: 2 }] }).liste.map((m) => m.detail), ['1 ligne', '2 lignes']);
});

test('le fichier cherché ressort dans le contenu, même au-delà des fichiers listés', () => {
  const e = { kind: 'file', module: 'app', membres: Array.from({ length: 5 }, (_, i) => ({ id: 'f' + i, name: 'f' + i + '.php', path: 'app/f' + i + '.php', lines: 10, module: 'app' })) };
  const sans = membresDe(e, 3);
  assert.deepEqual(sans.liste.map((m) => m.nom), ['f0.php', 'f1.php', 'f2.php']);
  assert.ok(sans.liste.every((m) => !m.cherche));
  assert.equal(sans.reste, 2);
  const dedans = membresDe(e, 3, 'f1');
  assert.deepEqual(dedans.liste.map((m) => m.cherche), [false, true, false]);
  const dehors = membresDe(e, 3, 'f4');
  assert.deepEqual(dehors.liste.map((m) => m.nom), ['f4.php', 'f0.php', 'f1.php']);
  assert.equal(dehors.liste[0].cherche, true);
  assert.equal(dehors.reste, 2);
  assert.ok(membresDe(e, 3, 'inconnu').liste.every((m) => !m.cherche));
});

test('le contenu dit quels fichiers sont sans lien, et combien au-delà des fichiers listés', () => {
  const e = { kind: 'class', module: 'app', membres: ['a', 'b', 'c'].map((id) => ({ id, lines: 10, module: 'app' })) };
  const { liste, sansLien } = membresDe(e, 2, null, new Set(['b', 'c', 'ailleurs']));
  assert.deepEqual(liste.map((m) => m.detail), ['10 lignes', '10 lignes · sans lien']);
  assert.equal(sansLien, 2);
  assert.equal(membresDe(e).sansLien, 0);
});

test('boucle : la fiche liste les autres fichiers par nom, le contenu d’un bâtiment les marque', () => {
  const groupe = ['a', 'b', 'c'], groupes = new Map(groupe.map((id) => [id, groupe]));
  const parId = new Map([['a', { id: 'a', name: 'z.js', path: 'x/z.js' }], ['b', { id: 'b', name: 'm.js', path: 'x/m.js' }], ['c', { id: 'c', name: 'c.js', path: 'x/c.js' }]]);
  assert.deepEqual(boucleDe(groupes, 'b', parId), { total: 3, autres: [{ id: 'c', nom: 'c.js', chemin: 'x/c.js' }, { id: 'a', nom: 'z.js', chemin: 'x/z.js' }], reste: 0 });
  assert.deepEqual([boucleDe(groupes, 'b', parId, 1).autres.length, boucleDe(groupes, 'b', parId, 1).reste], [1, 1]);
  assert.equal(boucleDe(groupes, 'd', parId), null);
  const e = { kind: 'class', module: 'app', membres: ['a', 'd', 'b'].map((id) => ({ id, lines: 10, module: 'app' })) };
  const { liste, enBoucle } = membresDe(e, 2, null, null, null, groupes);
  assert.deepEqual(liste.map((m) => m.detail), ['10 lignes · en boucle', '10 lignes']);
  assert.equal(enBoucle, 2);
  assert.equal(membresDe(e).enBoucle, 0);
});

test('un fichier qu’aucun test n’importe le dit dans sa fiche et dans le contenu de son bâtiment', () => {
  const e = { kind: 'class', module: 'app', membres: ['a', 'b', 'c'].map((id) => ({ id, lines: 10, module: 'app' })) }, ids = new Set(['b', 'c']);
  const { liste, sansTest } = membresDe(e, 2, null, null, null, null, ids);
  assert.deepEqual(liste.map((m) => m.detail), ['10 lignes', '10 lignes · sans test']);
  assert.deepEqual([sansTest, membresDe(e).sansTest], [2, 0]);
  assert.deepEqual(lignesDe({ id: 'b', kind: 'class' }, ids).at(-1), ['Tests', 'Aucun test ne l’importe, même indirectement']);
  for (const lignes of [lignesDe({ id: 'a', kind: 'class' }, ids), lignesDe({ id: 'b', kind: 'class' })]) assert.ok(!lignes.some(([libelle]) => libelle === 'Tests'));
});

test('la fiche dit combien de fois un fichier a été modifié en 12 mois, et se tait sans historique', () => {
  assert.deepEqual(lignesDe({ kind: 'class', commits: 1 }).at(-1), ['Historique', 'Modifié 1 fois en 12 mois']);
  assert.deepEqual(lignesDe({ kind: 'class', commits: 12 }).at(-1), ['Historique', 'Modifié 12 fois en 12 mois']);
  for (const e of [{ kind: 'class' }, { kind: 'class', commits: 0 }]) assert.ok(!lignesDe(e).some(([libelle]) => libelle === 'Historique'));
});

test('un fichier modifié selon git le dit dans sa fiche et dans le contenu de son bâtiment', () => {
  const e = { kind: 'class', module: 'app', membres: ['a', 'b', 'c'].map((id) => ({ id, lines: 10, module: 'app' })) };
  const { liste, modifies } = membresDe(e, 2, null, new Set(['b']), new Set(['b', 'c']));
  assert.deepEqual(liste.map((m) => m.detail), ['10 lignes', '10 lignes · sans lien · modifié']);
  assert.equal(modifies, 2);
  assert.equal(membresDe(e).modifies, 0);
  assert.deepEqual(lignesDe({ kind: 'class', modified: true }).at(-1), ['Git', 'Modifié depuis le dernier commit']);
  assert.ok(!lignesDe({ kind: 'class' }).some(([libelle]) => libelle === 'Git'));
});

test('la vue d’un fichier regroupé montre ses propres liens, celle du bâtiment ceux du groupe', () => {
  const el = (id, kind) => ({ id, name: id + '.js', path: `lib/${kind}/${id}.js`, layer: 'server', module: 'm', kind, lines: 10, complexity: 0.2, features: { functions: 2 } });
  const brut = { elements: [el('a', 'class'), el('b', 'class'), el('c', 'model'), el('d', 'model'), el('seul', 'routes')], links: [
    { from: 'a', to: 'b', kind: 'import' }, { from: 'a', to: 'c', kind: 'call' }, { from: 'b', to: 'd', kind: 'call' }, { from: 'seul', to: 'b', kind: 'import' }, { from: 'a', to: 'disparu', kind: 'call' },
  ] };
  const m = regrouper(brut, { seuil: 1, batimentsMax: 3 }), bouts = (l) => l.map((g) => g.autre).join();
  const a = vueDe(m, 'a'), groupe = m.elements.find((e) => e.id === batimentDe(m, 'a'));
  assert.equal(a.batiment, groupe);
  assert.equal(a.groupe, groupe);
  assert.deepEqual([a.element.path, a.element.lines, traitsDe(a.element)], ['lib/class/a.js', 10, ['2 fonctions']]);
  // Le lien interne au bâtiment (a → b) et le fichier exact au bout (c, pas son groupe).
  assert.deepEqual([bouts(a.liens.sortants), bouts(a.liens.entrants)], ['b,c', '']);
  assert.deepEqual([bouts(vueDe(m, 'b').liens.sortants), bouts(vueDe(m, 'b').liens.entrants)], ['d', 'a,seul']);
  const g = vueDe(m, groupe.id);
  assert.equal(g.element, groupe);
  assert.equal(g.groupe, null);
  assert.deepEqual([bouts(g.liens.sortants), g.liens.sortants[0].n, bouts(g.liens.entrants)], [batimentDe(m, 'c'), 2, 'seul']);
  // Un fichier seul dans son bâtiment désigne lui aussi le fichier exact, sans groupe où revenir.
  const seul = vueDe(m, 'seul');
  assert.equal(seul.groupe, null);
  assert.equal(bouts(seul.liens.sortants), 'b');
  assert.equal(vueDe(m, 'inconnu'), null);
  // Projet non regroupé : l'élément et son bâtiment ne font qu'un.
  assert.deepEqual([vueDe(brut, 'a').element, bouts(vueDe(brut, 'a').liens.sortants)], [brut.elements[0], 'b,c']);
});

test('un fichier rangé dans « autres modules » garde son module d’origine dans sa propre fiche', () => {
  const elements = Array.from({ length: 6 }, (_, i) => ({ id: 'f' + i, name: `f${i}.js`, path: `m${i >> 1}/f${i}.js`, layer: 'server', module: 'm' + (i >> 1), kind: 'class', lines: 1 }));
  const m = regrouper({ elements, links: [] }, { seuil: 1, modulesMax: 2, batimentsMax: 2 });
  assert.deepEqual(lignesDe(vueDe(m, 'f5').element).filter(([k]) => k.startsWith('Module')), [['Module', 'autres modules'], ['Module d’origine', 'm2']]);
  assert.deepEqual(lignesDe(vueDe(m, 'f0').element).filter(([k]) => k.startsWith('Module')), [['Module', 'm0']]);
});

test('l’adresse de l’éditeur encode le chemin, sous Windows comme sous POSIX', () => {
  assert.equal(adresseEditeur('D:\\Mes projets\\été', 'src/a#b 100%.js'), 'vscode://file/D:/Mes%20projets/%C3%A9t%C3%A9/src/a%23b%20100%25.js');
  assert.equal(adresseEditeur('C:\\', 'a.js'), 'vscode://file/C:/a.js');
  assert.equal(adresseEditeur('\\\\nas\\code', 'a.js'), 'vscode://file//nas/code/a.js');
  assert.equal(adresseEditeur('/home/léa/app', 'src/page?.js'), 'vscode://file/home/l%C3%A9a/app/src/page%3F.js');
  assert.equal(adresseEditeur('/', 'a.js'), 'vscode://file/a.js');
  // Sous POSIX, une barre inverse est un caractère du nom, pas un séparateur.
  assert.equal(adresseEditeur('/srv/a\\b', 'c.js'), 'vscode://file/srv/a%5Cb/c.js');
});

test('seul un vrai fichier se copie et s’ouvre : ni table, ni groupe, ni démo', () => {
  const m = { project: { key: 'd:/app' }, racine: 'D:\\app' }, e = { id: 'e1', kind: 'class', path: 'src/a.js' };
  assert.deepEqual(fichierDe(m, e), { chemin: 'src/a.js', editeur: 'vscode://file/D:/app/src/a.js' });
  assert.deepEqual(fichierDe({ project: m.project }, e), { chemin: 'src/a.js', editeur: null });
  assert.equal(fichierDe(m, { ...e, kind: 'table' }), null);
  assert.equal(fichierDe(m, { ...e, membres: [] }), null);
  assert.equal(fichierDe(m, { id: 'e2', kind: 'class' }), null);
  const demo = generateDemo();
  assert.ok(demo.elements.every((x) => fichierDe(demo, x) === null));
});

// Liens vers des fichiers donnés par [module, chemin, genre].
const aRanger = (bouts) => [bouts.map(([, , kind = 'import'], i) => ({ sens: 'sortant', kind, autre: 'e' + i, n: 1 })),
  new Map(bouts.map(([module, path], i) => ['e' + i, { id: 'e' + i, module, path }]))];
const fois = (n, module, dossier, kind) => Array.from({ length: n }, (_, i) => [module, `${dossier}f${i}.js`, kind]);
const resume = (r) => r && [r.par, ...r.groupes.map((g) => `${g.nom} ${g.liens.length} ${g.kind}`)];

test('jusqu’à douze liens la liste reste à plat, au-delà elle se range par module, le plus fourni d’abord', () => {
  assert.equal(rangerLiens(...aRanger([...fois(6, 'a', 'a/'), ...fois(6, 'b', 'b/')])), null);
  const [liste, parId] = aRanger([...fois(3, 'zoé', 'z/'), ...fois(6, 'a', 'a/', 'http'), ...fois(3, 'b', 'b/'), ...fois(1, 'b', 'b/', 'call'), ...fois(1, '*', '')]);
  const r = rangerLiens(liste, parId);
  assert.deepEqual(resume(r), ['module', 'a 6 http', 'b 4 null', 'zoé 3 import', 'Cœur de la ville 1 import']);
  assert.deepEqual(r.groupes.flatMap((g) => g.liens).map((l) => l.autre).sort(), liste.map((l) => l.autre).sort());
  assert.deepEqual(r.groupes[0].liens, liste.filter((l) => l.kind === 'http'), 'l’ordre de la liste est gardé dans un groupe');
});

test('un module qui porte presque tous les liens cède la place aux dossiers, s’ils le partagent', () => {
  const r = rangerLiens(...aRanger([...fois(8, 'racine', 'src/server/'), ...fois(4, 'racine', 'src/common/'), ...fois(2, 'racine', '')]));
  assert.deepEqual(resume(r), ['dossier', 'src/server 8 import', 'src/common 4 import', 'racine du projet 2 import']);
  assert.deepEqual(resume(rangerLiens(...aRanger([...fois(12, 'a', 'a/'), ...fois(2, 'b', 'b/')]))), ['module', 'a 12 import', 'b 2 import']);
});

test('sans groupes utiles la liste reste à plat : un seul dossier, ou presque un groupe par lien', () => {
  assert.equal(rangerLiens(...aRanger(fois(20, 'a', 'a/'))), null);
  assert.equal(rangerLiens(...aRanger(Array.from({ length: 14 }, (_, i) => ['m' + i, `m${i}/f.js`]))), null);
});

test('un bâtiment regroupé se range sous son propre dossier', () => {
  const [liste, parId] = aRanger([...fois(8, 'a', 'a/x/'), ...fois(6, 'a', 'a/y/')]);
  parId.set('e0', { id: 'e0', module: 'a', path: 'a/y', membres: [] });
  assert.deepEqual(resume(rangerLiens(liste, parId)), ['dossier', 'a/x 7 import', 'a/y 7 import']);
});

test('deux fichiers qui s’importent l’un l’autre : un seul lien, lu dans les deux sens', () => {
  const m = { elements: ['a', 'b'].map((id) => ({ id, name: id })), links: [{ from: 'a', to: 'b', kind: 'import', back: 'load' }] };
  const lus = (id) => { const { sortants, entrants } = liensDe(m, id); return [sortants, entrants].map((s) => s.map((g) => `${g.autre}:${g.kind}:${g.n}`).join()); };
  assert.deepEqual([lus('a'), lus('b')], [['b:import:1', 'b:import:1'], ['a:import:1', 'a:import:1']]);
  // a inclut b, qui importe une classe de a.
  m.links = [{ from: 'a', to: 'b', kind: 'include', back: 'load', backKind: 'import' }];
  assert.deepEqual([lus('a'), lus('b')], [['b:include:1', 'b:import:1'], ['a:import:1', 'a:include:1']]);
  // Un bout disparu ne laisse pas de retour.
  m.links = [{ from: 'a', to: 'fantome', kind: 'import', back: 'load' }];
  assert.deepEqual(lus('a'), ['', '']);
});

test('adresses servies : triées, sans rien d’autre que du texte, sans toucher au modèle', () => {
  const e = { id: 'a', routes: ['/z', '/a', 3, '', '/a/b'] };
  assert.deepEqual(adressesDe(e), ['/a', '/a/b', '/z']);
  assert.equal(e.routes[0], '/z');
  for (const x of [{}, { routes: 4 }, null]) assert.deepEqual(adressesDe(x), []);
});
