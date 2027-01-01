// Teste l'analyse de bout en bout sur de petits projets écrits pour l'occasion : couches, genres et
// modules, tables, liens d'un fichier à l'autre, .waferscape.json, cache, et les promesses faites à la
// visionneuse (identifiants uniques, aucun lien orphelin, tout élément placé).
import './francais.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser, ErreurDossier } from '../analyzer/analyze.js';
import { classer, moduleDe, moduleDeRepli, MODULE_RACINE } from '../analyzer/classer.js';
import { ErreurConfig } from '../analyzer/config.js';
import { analysePour } from '../analyzer/model.js';
import { extraire } from '../analyzer/scan.js';
import { layoutRadial } from '../viewer/layout.js';
import { liensDessines } from '../viewer/plafond.js';

// Écrit `arbre` (chemin relatif -> contenu) dans un dossier temporaire neuf, rendu puis effacé en fin de test.
function projet(t, arbre) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-test-'));
  ecrire(racine, arbre);
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  return racine;
}
function ecrire(racine, arbre) {
  for (const [rel, contenu] of Object.entries(arbre)) {
    const cible = path.join(racine, rel);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, contenu);
  }
}
const element = (m, chemin) => m.elements.find((e) => e.path === chemin);
const genres = (m) => Object.fromEntries(m.elements.filter((e) => e.kind !== 'table').map((e) => [e.path, `${e.layer}/${e.kind}`]));
const table = (m, nom) => m.elements.find((e) => e.kind === 'table' && e.name === nom);
// Liens qui partent de l'élément `chemin` : « nature:cible », triés.
const liensDe = (m, chemin) => {
  const noms = new Map(m.elements.map((e) => [e.id, e.name]));
  return m.links.filter((l) => l.from === element(m, chemin).id).map((l) => `${l.kind}:${noms.get(l.to)}`).sort();
};

// ---- Un projet JavaScript : React, un serveur Express, un modèle, un schéma SQL ---------------------
const BOUTIQUE = {
  'package.json': '{"name":"boutique-demo","dependencies":{"react":"18.2.0"}}',
  '.waferscape.json': '{"name":"Boutique","rules":[{"path":"src/util.js","module":"noyau"}]}',
  'index.html': '<!doctype html><html><head><link rel="stylesheet" href="styles/main.css"></head><body><a href="/admin">Admin</a><script src="main.js"></script></body></html>',
  'main.js': "import { createRoot } from 'react-dom/client';\nimport { api } from '@/lib/client';\napi.get('/api/produits/12');\n",
  'styles/main.css': '.a { color: red; }\n',
  'src/lib/client.js': 'export const api = { get: (url) => fetch(url) };\n',
  'src/api/server.js': "import express from 'express';\nimport { Produit } from '../models/produit';\nconst app = express();\napp.get('/api/produits/:id', (req, res) => res.json(Produit.trouver('SELECT * FROM produits WHERE id = 1')));\n",
  'src/models/produit.js': "import { Model } from 'sequelize';\nexport class Produit extends Model {}\n",
  'src/components/Fiche.jsx': "import { api } from '@/lib/client';\nexport function Fiche() { return <button onClick={() => api.get('/api/produits/3')}>Voir</button>; }\n",
  'src/util.js': 'export const double = (n) => n * 2;\n',
  'src/util.test.js': "import { double } from './util';\nit('double', () => {});\n",
  'scripts/build.js': "import fs from 'node:fs';\nfs.readFileSync('x');\n",
  'db/schema.sql': 'CREATE TABLE produits (\n  id INT PRIMARY KEY,\n  nom VARCHAR(80) NOT NULL,\n  prix DECIMAL(10,2) DEFAULT 0\n);\nCREATE TABLE commandes (\n  id INT PRIMARY KEY,\n  produit_id INT,\n  FOREIGN KEY (produit_id) REFERENCES produits(id)\n);\n',
};

test('projet JS : couche et genre de chaque fichier, entrée en tête', (t) => {
  const m = analyser(projet(t, BOUTIQUE));
  assert.equal(m.format, 'waferscape/0');
  assert.equal(m.elements[0].path, 'index.html');
  assert.deepEqual(genres(m), {
    'index.html': 'interface/entry',
    'main.js': 'front/page',
    'styles/main.css': 'front/style',
    'src/lib/client.js': 'front/functions',
    'src/api/server.js': 'server/routes',
    'src/models/produit.js': 'data/model',
    'src/components/Fiche.jsx': 'front/component',
    'src/util.js': 'front/functions',
      'src/util.test.js': 'front/test',
    'scripts/build.js': 'server/functions',
    'db/schema.sql': 'database/model',
  });
  assert.deepEqual(m.layers, ['interface', 'front', 'server', 'data', 'database']);
});

test('projet JS : modules, le premier dossier qui dit à quoi sert le fichier ; règle de .waferscape.json', (t) => {
  const m = analyser(projet(t, BOUTIQUE));
  const modules = Object.fromEntries(m.elements.map((e) => [e.path, e.module]));
  // Un dossier de type (api, components, styles) sous la racine, ou un conteneur générique (src, lib, scripts), n'est pas un module.
  assert.equal(modules['index.html'], MODULE_RACINE);
  assert.equal(modules['src/lib/client.js'], MODULE_RACINE);
  assert.equal(modules['src/api/server.js'], MODULE_RACINE);
  // Au premier niveau, un dossier est un module.
  assert.equal(modules['db/schema.sql'], 'db');
  assert.equal(modules['scripts/build.js'], MODULE_RACINE);
  assert.equal(modules['src/components/Fiche.jsx'], MODULE_RACINE);
  assert.equal(modules['src/models/produit.js'], MODULE_RACINE);
  // Le réglage du projet renomme le module de src/util.js.
  assert.equal(modules['src/util.js'], 'noyau');
  assert.ok(m.modules.includes('noyau'), 'module connu de la visionneuse');
});

test('modules égaux à la casse près : un seul secteur, sous la graphie d une règle, sinon la plus fréquente', (t) => {
  // Dossiers parents différents : Windows ne distingue pas deux dossiers voisins par la casse.
  const arbre = {
    'app/Analytic/A.php': '<?php class A {}\n',
    'lib/analytic/b.php': '<?php echo 1;\n',
    'lib/analytic/c.php': '<?php echo 2;\n',
    'app/Racine/D.php': '<?php class D {}\n',
    'app/Racine/E.php': '<?php class E {}\n',
    'index.php': '<?php echo 3;\n',
  };
  const m = analyser(projet(t, arbre));
  assert.deepEqual([...m.modules].sort(), ['analytic', MODULE_RACINE]);
  assert.equal(element(m, 'app/Analytic/A.php').module, 'analytic');
  assert.equal(element(m, 'app/Racine/D.php').module, MODULE_RACINE);

  const regle = JSON.stringify({ rules: [{ path: 'app/Analytic/**', module: 'ANAlytic' }] });
  const n = analyser(projet(t, { ...arbre, '.waferscape.json': regle }));
  assert.deepEqual([...n.modules].sort(), ['ANAlytic', MODULE_RACINE]);

  // À égalité, l'ordre des graphies tranche : le résultat ne dépend pas du parcours.
  const { 'lib/analytic/c.php': _, ...egal } = arbre;
  assert.ok(analyser(projet(t, egal)).modules.includes('Analytic'));
});

test('projet JS : tables nées du schéma, avec leurs colonnes et leur clé étrangère', (t) => {
  const m = analyser(projet(t, BOUTIQUE));
  const produits = table(m, 'produits'), commandes = table(m, 'commandes');
  assert.ok(produits && commandes, 'les deux tables existent');
  assert.equal(m.analysis.tables, 2);
  assert.equal(produits.layer, 'database');
  assert.equal(produits.path, 'db/schema.sql');
  assert.deepEqual(produits.features, { columns: 3, foreignKeys: 0, rows: 0 });
  assert.deepEqual(commandes.features, { columns: 2, foreignKeys: 1, rows: 0 });
  assert.ok(m.links.some((l) => l.kind === 'fk' && l.from === commandes.id && l.to === produits.id), 'clé étrangère commandes -> produits');
});

function ciblesFk(m, nom) {
  const id = table(m, nom).id;
  return m.links.filter((l) => l.kind === 'fk' && l.from === id)
    .map((l) => m.elements.find((e) => e.id === l.to).name).sort();
}

test('Doctrine résout les classes importées et les types des propriétés, y compris depuis le cache', (t) => {
  const racine = projet(t, {
    'src/Achat.php': String.raw`<?php
      namespace Boutique;
      use Doctrine\ORM\Mapping as D;
      use Clients\Personne as Client;
      #[D\Entity, D\Table(name: 'achats')]
      final class Achat {
        #[D\Id, D\Column(type: 'integer')] private int $id;
        #[D\ManyToOne(targetEntity: Client::class)]
        #[D\JoinColumn(nullable: false)] private $acheteur;
        #[D\OneToOne] #[D\JoinColumn] private ?BonLivraison $bon;
        #[D\OneToOne(mappedBy: 'achat')] private ?Facture $facture;
        #[D\OneToMany(targetEntity: Facture::class)] private $avoirs;
      }
      #[D\Entity] class Facture {}
      /** @ORM\\Entity */ class Ancienne {}`,
    'src/Bon.php': String.raw`<?php namespace Boutique;
      #[ORM\Entity] class BonLivraison { #[ORM\Column] private $id; }
      #[ORM\Entity] class Personne {}`,
    'src/Personne.php': String.raw`<?php namespace Clients;
      use Doctrine\ORM\Mapping\{Entity, Table, Column};
      #[Entity] #[Table(name: 'clients')] class Personne {
        #[Column] protected string $nom;
      }`,
  });
  for (const reused of [0, 3]) {
    const m = analyser(racine);
    assert.equal(m.analysis.cache.reused, reused);
    assert.equal(m.analysis.tables, 5);
    assert.deepEqual(table(m, 'achats').features, { columns: 3, foreignKeys: 2, rows: 0 });
    assert.deepEqual(ciblesFk(m, 'achats'), ['bon_livraison', 'clients']);
    assert.equal(table(m, 'clients').features.columns, 1);
    assert.deepEqual(liensDe(m, 'src/Bon.php'), ['sql:bon_livraison', 'sql:personne']);
  }
});

test('Laravel : création, colonnes et contraintes explicites ou déduites', (t) => {
  const chemin = 'database/migrations/1.php';
  const m = analyser(projet(t, {
    [chemin]: `<?php
      // Schema::create('fantome', function ($t) {});
      Schema::create("users", function (Blueprint $t) { $t->id(); });
      Schema::create('categories', function ($t) { $t->string('nom')->unique(); });
      Schema::create('ventes', function (Blueprint $table): void {
        $table->id();
        $table->foreignId('user_id')->constrained();
        $table->foreignId('category_id')->nullable()->constrained();
        $table->foreignId('autre')->constrained('adresses');
        $table->unsignedBigInteger('ref');
        $table->foreign('ref')->references('id')
          ->on('produits')->cascadeOnDelete();
        $table->timestamps();
        $table->index('ref');
        // $table->string('ignore');
      });`,
    's.sql': 'CREATE TABLE produits (id INT); CREATE TABLE adresses (id INT);',
  }));
  assert.equal(m.analysis.tables, 5);
  assert.deepEqual(table(m, 'ventes').features, { columns: 7, foreignKeys: 4, rows: 0 });
  assert.deepEqual(ciblesFk(m, 'ventes'), ['adresses', 'categories', 'produits', 'users']);
  assert.deepEqual(liensDe(m, chemin), ['sql:categories', 'sql:users', 'sql:ventes']);
});

test('Laravel : chaque relation polymorphe ajoute deux colonnes sans clé étrangère fixe', (t) => {
  const methodes = ['morphs', 'nullableMorphs', 'uuidMorphs', 'nullableUuidMorphs', 'ulidMorphs', 'nullableUlidMorphs'];
  const racine = projet(t, {
    'database/migrations/1.php': `<?php
      Schema::create('tags', function ($t) { $t->string('nom'); });
      ${methodes.map((methode, i) => `
        Schema::create('liens${i}', function (Blueprint $table) {
          $table->id();
          $table->${methode}('tag');
        });`).join('\n')}`,
  });
  for (const reused of [0, 1]) {
    const m = analyser(racine);
    assert.equal(m.analysis.cache.reused, reused);
    assert.equal(table(m, 'tags').features.columns, 1);
    for (const [i, methode] of methodes.entries()) {
      assert.deepEqual(table(m, `liens${i}`).features, { columns: 3, foreignKeys: 0, rows: 0 }, methode);
      assert.deepEqual(ciblesFk(m, `liens${i}`), [], methode);
    }
  }
});

test('UTF-16 marqué LE et BE : mêmes fichiers, tables et liens qu’en UTF-8', (t) => {
  const sources = {
    'schema.sql': BOUTIQUE['db/schema.sql'],
    'outil.ps1': 'function Lire-Produits {\n  Write-Output "Café"\n}\n',
  };
  const reference = analyser(projet(t, sources), { cache: false });
  assert.ok(element(reference, 'outil.ps1'));
  assert.ok(table(reference, 'produits') && table(reference, 'commandes'));
  for (const ordre of ['LE', 'BE']) {
    const fichiers = {
      'binaire.sql': Buffer.from([1, 0, 2, 3]),
      'sans-marque.ps1': Buffer.from(sources['outil.ps1'], 'utf16le'),
    };
    for (const [nom, texte] of Object.entries(sources)) {
      const octets = Buffer.from('\uFEFF' + texte, 'utf16le');
      fichiers[nom] = ordre === 'LE' ? octets : octets.swap16();
    }
    const racine = projet(t, fichiers);
    const modele = analyser(racine);
    assert.deepEqual(modele.elements, reference.elements, ordre);
    assert.deepEqual(modele.links, reference.links, ordre);
    assert.deepEqual(analyser(racine).analysis.cache, { reused: 2, read: 2 });
  }
});

test('Django : modèles concrets, relations entre applications et db_table après relecture du cache', (t) => {
  const racine = projet(t, {
    'app/models.py': `class Base(models.Model):
    class Meta:
        abstract = True
class Client(models.Model): nom = models.CharField()
class Achat(models.Model):
    client = models.ForeignKey(Client, on_delete=models.CASCADE)
    adresse = models.OneToOneField(
        'geo.Adresse', on_delete=models.CASCADE)
    tags = models.ManyToManyField(Tag)
    def exemple(self):
        autre = models.TextField()
    class Meta:
        db_table = 'Ventes'`,
    'geo/models/lieux.py': `class Adresse(models.Model):
    rue = models.CharField()
    class Meta:
        db_table = "lieux"`,
    'tests/models.py': 'class Exemple(models.Model): pass',
    'autre.py': '"""class Fantome(models.Model): pass"""',
  });
  const m = analyser(racine);
  assert.equal(m.analysis.tables, 3);
  assert.equal(table(m, 'app_client').features.columns, 1);
  assert.deepEqual(table(m, 'Ventes').features, { columns: 2, foreignKeys: 2, rows: 0 });
  assert.deepEqual(ciblesFk(m, 'Ventes'), ['app_client', 'lieux']);
  ecrire(racine, { 'geo/models/lieux.py': 'class Adresse(models.Model): pass' });
  const suite = analyser(racine);
  assert.ok(suite.analysis.cache.reused > 0);
  assert.deepEqual(ciblesFk(suite, 'Ventes'), ['app_client', 'geo_adresse']);
});

test('Django : to après on_delete, sans confondre les options avec des modèles', (t) => {
  const vente = `class Vente(models.Model):
    client = models.ForeignKey(
        on_delete=models.SET(choisir(1, to="Faux")),
        limit_choices_to={"nom__in": ["a", "b"]},
        help_text="), to='Faux'",  # to="Faux"
        to="geo.Client",
    )
    origine = models.OneToOneField(
        on_delete=models.CASCADE, to = 'self')
    inconnu = models.ForeignKey(on_delete=models.CASCADE)
    externe = models.OneToOneField(on_delete=models.CASCADE, to=choisir())`;
  assert.deepEqual(extraire('py', vente, 'app/models.py').fks, [
    ['app_vente', 'geo_client'], ['app_vente', 'app_vente'],
  ]);
  const racine = projet(t, {
    'app/models.py': vente,
    'geo/models.py': 'class Client(models.Model): pass',
  });
  assert.deepEqual(ciblesFk(analyser(racine), 'app_vente'), ['geo_client']);
  ecrire(racine, { 'geo/models.py': `class Client(models.Model):
    class Meta:
        db_table = "clients"` });
  const suite = analyser(racine);
  assert.deepEqual(suite.analysis.cache, { reused: 1, read: 1 });
  assert.deepEqual(ciblesFk(suite, 'app_vente'), ['clients']);
});

test('SQL : un mot du langage seulement lu ne crée aucune table, écrit ou créé il en reste une', (t) => {
  const m = analyser(projet(t, {
    'src/a.js': 'db.query("SELECT 1 FROM dual"); db.query("SELECT id FROM transaction");\n',
    'src/b.js': 'db.query("SELECT 2 FROM dual"); db.query("INSERT INTO transaction (id) VALUES (1)");\n',
    'src/c.js': 'db.query("SELECT id FROM engine");\n',
    'src/d.js': 'db.query("SELECT id FROM engine");\n',
    'z/schema.sql': 'CREATE TABLE engine (id INT);\n',
  }));
  assert.deepEqual(m.elements.filter((e) => e.kind === 'table').map((e) => e.name).sort(), ['engine', 'transaction']);
  assert.deepEqual(liensDe(m, 'src/a.js'), ['sql:transaction']);
});

test('Prisma : tables renommées, colonnes physiques et côté porteur de la relation', (t) => {
  const chemin = 'prisma/schema.prisma';
  const m = analyser(projet(t, {
    [chemin]: `// model Faux { id Int @id }
model Post {
  id Int @id
  userId Int
  auteur User @relation(fields: [userId], references: [id])
  titre String @default("@@map(faux)")
  @@map("articles")
}
model User {
  id Int @id
  articles Post[]
  @@map("Clients")
}
model Pays { id Int @id }`,
    'tests/schema.prisma': 'model Exemple { id Int @id }',
    'app.js': 'query("SELECT * FROM clients")',
  }));
  assert.equal(m.analysis.tables, 3);
  assert.equal(genres(m)[chemin], 'database/model');
  assert.equal(table(m, 'Pays').features.columns, 1);
  assert.deepEqual(table(m, 'Clients').features, { columns: 1, foreignKeys: 0, rows: 0 });
  assert.deepEqual(table(m, 'articles').features, { columns: 3, foreignKeys: 1, rows: 0 });
  assert.deepEqual(ciblesFk(m, 'articles'), ['Clients']);
  assert.deepEqual(liensDe(m, 'app.js'), ['sql:Clients']);
});

test('SQL : le schéma fixe la graphie et les liens ignorent la casse', (t) => {
  const m = analyser(projet(t, {
    'a.php': '<?php query("SELECT * FROM users"); query("INSERT INTO orders VALUES (1, 2)");',
    's.sql': 'CREATE TABLE Users (id int, nom text); CREATE TABLE Orders (id int, user_id int, FOREIGN KEY (user_id) REFERENCES USERS(id));',
  }));
  assert.equal(m.analysis.tables, 2);
  const commandes = table(m, 'Orders'), clients = table(m, 'Users');
  assert.deepEqual(commandes.features, { columns: 2, foreignKeys: 1, rows: 0 });
  assert.equal(commandes.path, 's.sql');
  assert.deepEqual(liensDe(m, 'a.php'), ['sql:Orders', 'sql:Users']);
  assert.ok(m.links.some((l) => l.kind === 'fk' && l.from === commandes.id && l.to === clients.id));
});

test('SQL : deux fichiers lecteurs suffisent malgré la casse, la première graphie reste', (t) => {
  const m = analyser(projet(t, {
    'a.sql': 'SELECT * FROM Clients;',
    'b.sql': 'SELECT * FROM clients;',
  }));
  assert.equal(m.analysis.tables, 1);
  assert.deepEqual(liensDe(m, 'a.sql'), ['sql:Clients']);
  assert.deepEqual(liensDe(m, 'b.sql'), ['sql:Clients']);
  assert.equal(m.analysis.limits, undefined);
});

test('SQL : le bilan signale une table lue par un seul fichier dans les deux langues', (t) => {
  const m = analyser(projet(t, { 'a.sql': 'SELECT * FROM Clients; SELECT * FROM clients;' }));
  assert.equal(m.analysis.tables, 0);
  assert.deepEqual(m.analysis.limits, ['1 table lue une seule fois non dessinée.']);
  assert.deepEqual(analysePour(m.analysis, 'en').limits, ['1 table read only once omitted.']);
});

test('SQL : DROP cite sans faire exister la table, TRUNCATE reste une écriture', (t) => {
  const m = analyser(projet(t, {
    'a.sql': 'DROP TABLE IF EXISTS anciens; DROP TABLE clients;',
    'b.sql': 'DROP TABLE anciens; CREATE TABLE Clients (id int); TRUNCATE TABLE sessions;',
  }));
  assert.equal(table(m, 'anciens'), undefined);
  assert.ok(table(m, 'sessions'));
  assert.deepEqual(liensDe(m, 'a.sql'), ['sql:Clients']);
  assert.equal(m.analysis.limits, undefined);
});

test('projet JS : liens d un fichier à l autre, par nature', (t) => {
  const m = analyser(projet(t, BOUTIQUE));
  assert.deepEqual(liensDe(m, 'index.html'), ['include:main.css', 'include:main.js']);
  // « @/ » vient des chemins de tsconfig.json (ceux de Vite par défaut).
  assert.deepEqual(liensDe(m, 'main.js'), ['http:server.js', 'import:client.js']);
  // La route déclarée (/api/produits/:id) rejoint la page qui l'appelle ; la requête rejoint sa table.
  assert.deepEqual(liensDe(m, 'src/api/server.js'), ['import:produit.js', 'sql:produits']);
  assert.deepEqual(liensDe(m, 'src/components/Fiche.jsx'), ['http:server.js', 'import:client.js']);
  assert.deepEqual(liensDe(m, 'src/util.test.js'), ['import:util.js']);
  assert.equal(m.analysis.links, m.links.length);
});

for (const extension of ['html', 'php']) test(`page ${extension} : imports des scripts en ligne`, (t) => {
  const page = 'pages/index.' + extension;
  const m = analyser(projet(t, {
    [page]: `<script type="module" src="./externe.js"></script>
      <script type="module">
        import { a, b } from './js/app.js';
        ${extension === 'php' ? 'const id = <?= $id ?>;' : ''}
        import '/js/site.js';
      </script>
      <script type="importmap">{"imports":{"app":"./ignore.js","autre":"import './ignore.js'"}}</script>
      <script type=application/json>{"texte":"import './ignore.js'"}</script>`,
    'pages/externe.js': 'export default 1;',
    'pages/js/app.js': 'export const a = 1, b = 2;',
    'public/js/site.js': 'export default 3;',
    'pages/ignore.js': 'export default 4;',
  }));
  assert.deepEqual(liensDe(m, page), ['import:app.js', 'import:site.js', 'include:externe.js']);
  assert.equal(m.links.find((l) => l.to === element(m, 'pages/js/app.js').id).refs, 2);
});

test('projet JS : nom, racine et clé du projet ; bilan de l analyse', (t) => {
  const racine = projet(t, BOUTIQUE);
  const m = analyser(racine);
  assert.equal(m.project.name, 'Boutique');
  assert.equal(m.project.root, path.basename(racine));
  assert.equal(m.project.key, racine.replace(/\\/g, '/').toLowerCase());
  assert.equal(m.analysis.files, 11);
  assert.equal(m.analysis.limits, undefined, 'rien à signaler sur un petit projet');
  assert.equal(m.analysis.empty, undefined);
  assert.equal(typeof m.analysis.ms, 'number');
});

// ---- Un projet PHP (routes, modèles, vues) avec un bout de Python à côté ---------------------------
const CATALOGUE = {
  'index.php': "<?php require __DIR__ . '/app/boot.php'; ?>\n<!doctype html><html><body><h1>Catalogue</h1><a href=\"/produits/5\">Voir</a><a href=\"/paniers\">Paniers</a></body></html>\n",
  'app/boot.php': "<?php\nrequire __DIR__ . '/outils.php';\nrequire __DIR__ . '/routes.php';\n",
  'app/routes.php': "<?php\n$router->get('/produits', 'Produit@liste');\n$router->get('/produits/:id', 'Produit@voir');\n$router->post('/produits', 'Produit@creer');\n",
  'app/Base/ModeleBase.php': "<?php\nnamespace App\\Base;\nclass ModeleBase {}\n",
  'app/modeles/Produit.php': "<?php\nnamespace App;\nuse App\\Base\\ModeleBase as Base;\nclass Produit extends Base\n{\n  public function prix($n) { return $n * 2; }\n}\n",
  'app/liste.php': "<?php\nnamespace App;\nuse App\\Produit as P;\nfunction prix($n) { return $n; }\n$p = new P();\n",
  'app/outils.php': "<?php\nnamespace App;\nfunction prix($n) { return round($n, 2); }\n",
  'app/vues/liste.php': "<h1>Catalogue</h1>\n<ul>\n<?php foreach ($items as $i): ?>\n<li><?= prix($i->prix) ?></li>\n<?php endforeach ?>\n</ul>\n",
  'py/__init__.py': '',
  'py/modeles.py': 'from sqlalchemy import Column, Integer\nfrom sqlalchemy.orm import declarative_base\n\nBase = declarative_base()\n\n\nclass Panier(Base):\n    __tablename__ = "paniers"\n    id = Column(Integer, primary_key=True)\n',
  'py/vues.py': 'from .modeles import Panier\nfrom flask import Blueprint\n\nbp = Blueprint("vues", __name__)\n\n\n@bp.route("/paniers")\ndef paniers():\n    return Panier.query.all()\n',
};

test('projet PHP et Python : couches et genres', (t) => {
  const m = analyser(projet(t, CATALOGUE));
  assert.deepEqual(genres(m), {
    'index.php': 'interface/entry',
    'app/boot.php': 'server/functions',
    'app/routes.php': 'server/routes',
    'app/Base/ModeleBase.php': 'data/model',
    'app/modeles/Produit.php': 'data/model',
    'app/liste.php': 'server/functions',
    'app/outils.php': 'server/functions',
    'app/vues/liste.php': 'interface/page',
    'py/modeles.py': 'data/model',
    'py/vues.py': 'server/routes',
  });
  // Un fichier vide (py/__init__.py) n'entre pas dans la ville.
  assert.equal(m.analysis.files, 10);
});

test('projet PHP et Python : inclusions, alias d import, appels et routes', (t) => {
  const m = analyser(projet(t, CATALOGUE));
  assert.deepEqual(liensDe(m, 'index.php'), ['http:routes.php', 'http:vues.py', 'include:boot.php']);
  assert.deepEqual(liensDe(m, 'app/boot.php'), ['include:outils.php', 'include:routes.php']);
  // « use App\Base\ModeleBase as Base » : la classe mère est retrouvée derrière son alias.
  assert.deepEqual(liensDe(m, 'app/modeles/Produit.php'), ['import:ModeleBase.php']);
  // « use App\Produit as P ; new P() » : la classe utilisée est retrouvée derrière son alias.
  assert.deepEqual(liensDe(m, 'app/liste.php'), ['import:Produit.php']);
  // prix() est déclarée dans deux fichiers : le premier par ordre de chemin l'emporte.
  assert.deepEqual(liensDe(m, 'app/vues/liste.php'), ['call:liste.php']);
  assert.deepEqual(liensDe(m, 'py/vues.py'), ['import:modeles.py']);
});

test('Python : chaque nom importé compte pour sa propre cible', (t) => {
  const m = analyser(projet(t, {
    'pkg/__init__.py': 'f = 1\ng = 2\n',
    'pkg/a.py': 'x = 1\ny = 2\n',
    'pkg/b.py': 'B = 1\n',
    'pkg/c.py': 'C = 1\n',
    'pkg/sous/__init__.py': 'S = 1\n',
    'pkg/vide/__init__.py': '',
    'absolu.py': 'from pkg import a, b, c\n',
    'pkg/relatif.py': 'from . import (a as alias, b, c,)\n',
    'mixte.py': 'from pkg import f, a, g, sous, vide\n',
    'symboles.py': 'from pkg.a import x, y\n',
    'espace/seul/__init__.py': 'S = 1\n',
    'sans_parent.py': 'from espace import seul\n',
    'src/librairie/__init__.py': '',
    'src/librairie/un.py': 'A = 1\n',
    'src/librairie/deux.py': 'B = 2\n',
    'tests/usage.py': 'from librairie import un, deux, inconnu\n',
  }));
  const chemins = new Map(m.elements.map((e) => [e.id, e.path]));
  const refs = (chemin) => m.links.filter((l) => chemins.get(l.from) === chemin && l.kind === 'import')
    .map((l) => [chemins.get(l.to), l.refs]).sort();
  const modules = [['pkg/a.py', 1], ['pkg/b.py', 1], ['pkg/c.py', 1]];
  assert.deepEqual(refs('absolu.py'), modules);
  assert.deepEqual(refs('pkg/relatif.py'), modules);
  assert.deepEqual(refs('mixte.py'), [['pkg/__init__.py', 2], ['pkg/a.py', 1], ['pkg/sous/__init__.py', 1]]);
  assert.deepEqual(refs('symboles.py'), [['pkg/a.py', 2]]);
  assert.deepEqual(refs('sans_parent.py'), [['espace/seul/__init__.py', 1]]);
  assert.deepEqual(refs('tests/usage.py'), [['src/librairie/deux.py', 1], ['src/librairie/un.py', 1]]);
});

// ---- Python en disposition « src/ » ------------------------------------------------------------------
test('Python « src/ » : les paquets sont reliés depuis tests et scripts, monorepo compris', (t) => {
  const m = analyser(projet(t, {
    'src/pkg/__init__.py': '', // vide : absent de la ville, mais il fait de src/pkg un paquet.
    'src/pkg/core.py': 'def f():\n    return 1\n',
    'src/pkg/outils/logging.py': 'def g():\n    return 2\n',
    'tests/test_core.py': 'from pkg.core import f\nimport logging\nimport outils.logging\n',
    'scripts/run.py': 'import pkg.core\n',
    'apps/a/src/commun/__init__.py': '',
    'apps/a/src/commun/a.py': 'A = 1\n',
    'apps/a/tests/test_a.py': 'from commun import a\n',
    'apps/b/src/commun/__init__.py': '',
    'apps/b/src/commun/a.py': 'A = 2\n',
    'apps/b/tests/test_b.py': 'from commun import a\n',
    'outils_divers/x.py': 'from commun import a\n', // deux candidats, aucun projet autour : pas de lien.
  }));
  const cibles = (chemin) => m.links.filter((l) => l.from === element(m, chemin).id).map((l) => m.elements.find((e) => e.id === l.to).path);
  assert.deepEqual(cibles('tests/test_core.py'), ['src/pkg/core.py']);
  assert.deepEqual(cibles('scripts/run.py'), ['src/pkg/core.py']);
  assert.deepEqual(cibles('apps/a/tests/test_a.py'), ['apps/a/src/commun/a.py']);
  assert.deepEqual(cibles('apps/b/tests/test_b.py'), ['apps/b/src/commun/a.py']);
  assert.deepEqual(cibles('outils_divers/x.py'), []);
});

// ---- .waferscape.json -------------------------------------------------------------------------------

// Un projet sans page : son serveur prend le cœur de la ville.
const API = {
  'package.json': '{"name":"api-demo","dependencies":{"express":"4.0.0"}}',
  'server.js': "import express from 'express';\nconst app = express();\napp.get('/api/a', f);\napp.post('/api/b', f);\napp.get('/api/c', f);\n",
  'web/appel.jsx': "export function Appel() { return <a onClick={() => fetch('/api/a')}>A</a>; }\n",
};

test('serveur au cœur faute de page : il garde son rôle, ses traits et ses liens HTTP', (t) => {
  const m = analyser(projet(t, API)), coeur = m.elements[0];
  assert.equal(coeur.path, 'server.js');
  assert.deepEqual([coeur.layer, coeur.kind], ['interface', 'entry'], 'la place centrale ne change pas');
  assert.deepEqual(coeur.role, { layer: 'server', kind: 'routes' });
  assert.deepEqual(coeur.features, { routes: 3 });
  assert.deepEqual(liensDe(m, 'web/appel.jsx'), ['http:server.js']);
  assert.ok(m.elements.slice(1).every((e) => !('role' in e)), 'seul le cœur porte un rôle');
  assert.equal(layoutRadial(m).core.id, coeur.id);
});

test('cœur désigné par une règle : le rôle deviné reste ; une vraie page n en porte pas', (t) => {
  const page = { ...API, 'index.html': '<a href="/x">x</a><script src="web/appel.jsx"></script>' };
  const m = analyser(projet(t, { ...page, '.waferscape.json': '{"rules":[{"path":"server.js","kind":"entry"}]}' }));
  assert.equal(m.elements[0].path, 'server.js');
  assert.deepEqual(m.elements[0].role, { layer: 'server', kind: 'routes' });
  assert.deepEqual(m.elements[0].features, { routes: 3 });
  const sans = analyser(projet(t, page)).elements[0];
  assert.equal(sans.path, 'index.html');
  assert.ok(!('role' in sans));
  assert.equal(sans.features.scripts, 1);
});

test('.waferscape.json : exclusions et retouches de couche ou de genre', (t) => {
  const m = analyser(projet(t, { ...BOUTIQUE, '.waferscape.json': '{"exclude":["db/**","*.test.js"],"rules":[{"path":"src/api/server.js","module":"api"},{"path":"main.js","layer":"interface","kind":"page"}]}' }));
  assert.equal(element(m, 'db/schema.sql'), undefined, 'db/** exclu');
  assert.equal(element(m, 'src/util.test.js'), undefined, '*.test.js exclu');
  assert.equal(m.analysis.tables, 0, 'plus de schéma, plus de tables');
  assert.equal(element(m, 'src/api/server.js').module, 'api');
  assert.equal(element(m, 'main.js').layer, 'interface');
  assert.equal(element(m, 'main.js').kind, 'page');
  // Deux interfaces : l'entrée reste en tête, la seconde a son anneau autour du cœur.
  assert.equal(m.elements[0].path, 'index.html');
  assert.deepEqual(layoutRadial(m).ignores, []);
});

test('.waferscape.json : maxLinks borne les liens dessinés et la limite est dite', (t) => {
  const m = analyser(projet(t, { ...BOUTIQUE, '.waferscape.json': '{"name":"Boutique","maxLinks":5}' }));
  const entier = analyser(projet(t, BOUTIQUE));
  assert.ok(entier.links.length > 5);
  assert.deepEqual(m.links, entier.links, 'le modèle porte tous les liens');
  assert.equal(m.analysis.links, entier.links.length);
  const dessines = liensDessines(m);
  assert.equal(dessines.length, 5);
  // Chaque nature garde son tour : le plafond ne garde pas que les cinq premières inclusions et imports.
  assert.deepEqual(dessines.map((l) => l.kind).sort(), ['fk', 'http', 'import', 'include', 'sql']);
  assert.equal(m.analysis.limits.length, 1);
  assert.match(m.analysis.limits[0], new RegExp(`^${entier.links.length - 5} liens non dessinés \\(plafond de 5\\)`));
  assert.deepEqual(liensDessines(analyser(projet(t, { ...BOUTIQUE, '.waferscape.json': '{"maxLinks":0}' }))), []);
  assert.equal(entier.analysis.limits, undefined);
  assert.equal(liensDessines(entier), entier.links, 'sous le plafond, tout est dessiné');
});

test('Bibliothèques recopiées : bilan bilingue, liens du projet et réaffichage', (t) => {
  const d = projet(t, {
    'index.php': "<?php require 'app.php'; require 'lib/phpmailer/PHPMailer.php';",
    'app.php': '<?php echo 1;',
    'lib/phpmailer/PHPMailer.php': '<?php class PHPMailer {}',
    'bis/PHPMailer/class.phpmailer.php': '<?php echo 2;',
    'vendor/autre.php': '<?php echo 3;',
  });
  const m = analyser(d);
  assert.equal(m.analysis.files, 2);
  assert.deepEqual(liensDe(m, 'index.php'), ['include:app.php']);
  assert.match(m.analysis.limits[0], /^2 dossiers de bibliothèques écartés \(PHPMailer\).*includeLibraries/);
  assert.match(analysePour(m.analysis, 'en').limits[0], /^2 library folders skipped \(PHPMailer\).*includeLibraries/);
  ecrire(d, { '.waferscape.json': '{"includeLibraries":true,"exclude":["bis/"]}' });
  const complet = analyser(d);
  assert.equal(complet.analysis.files, 3);
  assert.deepEqual(liensDe(complet, 'index.php'), ['include:PHPMailer.php', 'include:app.php']);
  assert.equal(complet.analysis.limits, undefined);
});

test('.waferscape.json fautif : la clé ou la valeur fautive est nommée', (t) => {
  const cas = [
    ['{"exlude": []}', /clé « exlude » inconnue/],
    ['{"name": 3}', /« name » doit être un nom/],
    ['{"exclude": "src"}', /« exclude » doit être une liste de motifs de chemin/],
    ['{"maxLinks": -1}', /« maxLinks » doit être un nombre entier positif/],
    ['{"includeLibraries": "false"}', /« includeLibraries » doit être true ou false/],
    ['{"rules": [{"path": "a", "layer": "midi"}]}', /règle 1 de « rules », couche « midi » inconnue/],
    ['{"rules": [{"path": "a", "kind": "fusee"}]}', /règle 1 de « rules », genre « fusee » inconnu/],
    ['{"rules": [{"layer": "server"}]}', /règle 1 de « rules », « path » doit être un motif de chemin/],
    ['{\n  "name": "x",\n}', /n'est pas du JSON valide \(ligne 3, colonne 1\) : un nom de propriété \(entre guillemets\)/],
    ['{"name": ', /n'est pas du JSON valide \(ligne 1, colonne 10\) : le texte s'arrête avant la fin/],
    ['{"exclude": ["app\\Api"]}',/n'est pas du JSON valide \(ligne 1, colonne \d+\) : « \\ » suivi de ce caractère/],
    ['{"name": "x" "exclude": []}', /\(ligne 1, colonne 14\) : une virgule ou une accolade fermante est attendue après cette valeur/],
    ['{"name" "x"}', /deux-points sont attendus après ce nom/],
    ['{"name": "x"} suite', /du texte suit la fin de l'objet/],
    ['{"name": "x', /une chaîne n'est pas fermée/],
    ['{name: 1}', /un nom de propriété \(entre guillemets\)/],
    ['{"a": 01}', /caractère inattendu ici/],
    ['[]', /doit contenir un objet/],
  ];
  for (const [contenu, motifAttendu] of cas) {
    const racine = projet(t, { 'index.html': '<html></html>', '.waferscape.json': contenu });
    assert.throws(() => analyser(racine), (err) => err instanceof ErreurConfig && motifAttendu.test(err.message), contenu);
  }
});

test('nom du projet : package.json, composer.json, pyproject.toml, puis le dossier', (t) => {
  const page = { 'index.html': '<html></html>' };
  assert.equal(analyser(projet(t, { ...page, 'package.json': '{"name":"mon-paquet"}' })).project.name, 'mon-paquet');
  assert.equal(analyser(projet(t, { ...page, 'composer.json': '{"name":"editeur/catalogue"}' })).project.name, 'editeur/catalogue');
  assert.equal(analyser(projet(t, { ...page, 'pyproject.toml': '[project]\nname = "catalogue"\n' })).project.name, 'catalogue');
  const racine = projet(t, { ...page, 'package.json': '{pas de nom' });
  assert.equal(analyser(racine).project.name, path.basename(racine), 'package.json illisible : nom du dossier');
});

test('nom du projet Python : [project] prime sur les outils et sur Poetry', (t) => {
  const racine = projet(t, { 'main.py': '', 'pyproject.toml': '[tool.example]\nname = "outil"\n[project]\nname = "vrai"' });
  assert.equal(analyser(racine).project.name, 'vrai');
  ecrire(racine, { 'pyproject.toml': [
    '[tool.poetry]', 'name = "ancien"', '  [project] # métadonnées', '# name = "ignoré"', "  name = 'vrai' # nom affiché",
  ].join('\r\n') });
  assert.equal(analyser(racine).project.name, 'vrai');
});

test('nom du projet Python : repli sur Poetry puis le dossier, jamais sur une source', (t) => {
  const racine = projet(t, { 'main.py': '', 'pyproject.toml': '[project]\n[[tool.poetry.source]]\nname = "pypi"' });
  assert.equal(analyser(racine).project.name, path.basename(racine));
  ecrire(racine, { 'pyproject.toml': '[tool.poetry]\nname = "catalogue"' });
  assert.equal(analyser(racine).project.name, 'catalogue');
  ecrire(racine, { 'pyproject.toml': [
    '[project]', 'description = """Exemple :', 'name = "exemple"', '"""', 'name = "  "',
    '[project.scripts]', 'name = "commande"', '[tool.poetry]', 'name = "catalogue"',
  ].join('\n') });
  assert.equal(analyser(racine).project.name, 'catalogue');
});

test('nom du projet : les réglages et manifestes JSON priment sur pyproject.toml', (t) => {
  const racine = projet(t, { 'main.py': '', 'pyproject.toml': '[project]\nname = "python"' });
  for (const fichier of ['composer.json', 'package.json', '.waferscape.json']) {
    ecrire(racine, { [fichier]: JSON.stringify({ name: fichier }) });
    assert.equal(analyser(racine).project.name, fichier);
  }
});

test('dossier absent : la cause est dite, sans pile d appels', () => {
  assert.throws(() => analyser(path.join(os.tmpdir(), 'waferscape-inexistant')), (err) => err instanceof ErreurDossier && /n'est pas un dossier\./.test(err.message));
});

// ---- Cache ------------------------------------------------------------------------------------------

test('cache : ce qui n a pas changé n est pas relu, un fichier modifié l est', (t) => {
  const racine = projet(t, BOUTIQUE);
  const fichierCache = path.join(racine, '.waferscape-cache', 'extraits.json');
  const reference = analyser(racine);
  assert.deepEqual(reference.analysis.cache, { reused: 0, read: 11 });
  assert.ok(fs.existsSync(fichierCache), 'cache écrit dans le projet');
  assert.deepEqual(analyser(racine).analysis.cache, { reused: 11, read: 0 });
  ecrire(racine, { 'src/util.js': 'export const double = (n) => n * 2;\nexport const triple = (n) => n * 3;\n' });
  assert.deepEqual(analyser(racine).analysis.cache, { reused: 10, read: 1 });
  // Sans cache : tout est relu, et le fichier en place n'est pas touché.
  const avant = fs.readFileSync(fichierCache, 'utf8');
  assert.deepEqual(analyser(racine, { cache: false }).analysis.cache, { reused: 0, read: 11 });
  assert.equal(fs.readFileSync(fichierCache, 'utf8'), avant);
  // Cache illisible : on analyse sans.
  fs.writeFileSync(fichierCache, '{pas du JSON');
  const sansCache = analyser(racine);
  assert.deepEqual(sansCache.analysis.cache, { reused: 0, read: 11 });
  assert.equal(sansCache.elements.length, reference.elements.length);
});

test('cache : le dossier s ignore lui-même dans git, sans écraser un .gitignore déjà là', (t) => {
  const racine = projet(t, BOUTIQUE);
  const ignore = path.join(racine, '.waferscape-cache', '.gitignore');
  const git = spawnSync('git', ['init', '-q'], { cwd: racine });
  analyser(racine);
  assert.match(fs.readFileSync(ignore, 'utf8'), /^\*$/m);
  if (git.status === 0) {
    const etat = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: racine, encoding: 'utf8' });
    assert.equal(etat.status, 0);
    assert.ok(etat.stdout.includes('package.json'), 'git voit bien le projet');
    assert.ok(!etat.stdout.includes('.waferscape-cache'), `cache visible dans git : ${etat.stdout}`);
  } else t.diagnostic('git absent : contrôle par git status sauté');
  fs.writeFileSync(ignore, 'extraits.json\n');
  analyser(racine);
  assert.equal(fs.readFileSync(ignore, 'utf8'), 'extraits.json\n');
});

// ---- Promesses faites à la visionneuse ----------------------------------------------------------------

// Identifiants uniques, liens entre éléments existants, complexité dans [0, 1], traits présents, modules et couches connus.
function verifierPromesses(m) {
  assert.equal(new Set(m.elements.map((e) => e.id)).size, m.elements.length, 'identifiants uniques');
  const ids = new Set(m.elements.map((e) => e.id));
  for (const l of m.links) assert.ok(ids.has(l.from) && ids.has(l.to), `lien orphelin : ${JSON.stringify(l)}`);
  for (const e of m.elements) {
    assert.ok(Number.isFinite(e.complexity) && e.complexity >= 0 && e.complexity <= 1, `complexité de ${e.path}`);
    assert.equal(typeof e.features, 'object');
    assert.ok(m.modules.includes(e.module), `module de ${e.path} déclaré`);
    assert.ok(m.layers.includes(e.layer), `couche « ${e.layer} » de ${e.path} déclarée`);
  }
}

test('la visionneuse place tout élément d un modèle analysé, sans rien ignorer', (t) => {
  for (const arbre of [BOUTIQUE, CATALOGUE]) {
    const m = analyser(projet(t, arbre));
    verifierPromesses(m);
    const L = layoutRadial(m);
    assert.equal(L.core.kind, 'entry');
    assert.equal(L.placed.length + 1, m.elements.length);
    assert.deepEqual(L.ignores, []);
  }
});

test('classer : le dossier puis le contenu décident ; moduleDe saute les conteneurs', () => {
  const vide = {};
  assert.deepEqual(classer('tests/units/FactureTest.php', 'php', vide), { layer: 'server', kind: 'test' });
  assert.deepEqual(classer('app/views/liste.blade.php', 'php', { hors: 10, dans: 0, balises: 4 }), { layer: 'interface', kind: 'page' });
  assert.deepEqual(classer('app/Http/Controllers/Produit.php', 'php', { classes: 1 }), { layer: 'server', kind: 'class' });
  assert.deepEqual(classer('migrations/2024_01_01_users.php', 'php', { classes: 1 }), { layer: 'data', kind: 'model' });
  assert.deepEqual(classer('src/components/Fiche.jsx', 'js', { composant: 1 }), { layer: 'front', kind: 'component' });
  assert.deepEqual(classer('src/api/client.js', 'js', { dom: 1 }), { layer: 'front', kind: 'functions' }, 'le DOM dit navigateur, même sous api/');
  // Sans signal, un fichier JavaScript suit la priorité donnée (le projet a-t-il une bibliothèque front ?).
  const muet = classer('src/a.js', 'js', vide, 'server');
  assert.deepEqual([muet.layer, muet.kind, muet.hesite], ['server', 'functions', true]);
  assert.equal(classer('src/b.py', 'py', vide).layer, 'server');
  assert.equal(classer('db/a.sql', 'sql', vide).layer, 'database');
  assert.equal(moduleDe('index.php'), MODULE_RACINE);
  assert.equal(moduleDe('src/app/Controller/X.php'), MODULE_RACINE);
  assert.equal(moduleDe('src/Controller/X.php'), MODULE_RACINE, 'un dossier de type n est pas un module');
  assert.equal(moduleDe('src/orders/a.js'), 'orders', 'le module garde l orthographe de son dossier');
  assert.equal(moduleDe('tests/units/a.js'), MODULE_RACINE, 'un dossier de tests n est pas un module');
});

test('classer : une bibliothèque à portée (@angular/core) dit le côté du fichier', () => {
  const place = (spec, prior) => { const r = classer('src/app.ts', 'ts', { imports: [spec] }, prior); return [r.layer, Boolean(r.hesite)]; };
  // Le penchant du projet est toujours l'inverse du résultat attendu : seul l'import décide.
  for (const spec of ['@angular/core', '@angular/core/testing', '@mui/material', '@tanstack/react-query', '@remix-run/react']) assert.deepEqual(place(spec, 'server'), ['front', false], spec);
  for (const spec of ['@nestjs/common', '@aws-sdk/client-s3', '@fastify/cors', '@apollo/server']) assert.deepEqual(place(spec, 'front'), ['server', false], spec);
  // Un paquet nommé en entier l'emporte sur sa portée.
  assert.deepEqual(place('@apollo/client', 'server'), ['front', false]);
  assert.deepEqual(place('@remix-run/node', 'front'), ['server', false]);
  // Une portée inconnue ou un alias de dossier ne dit rien.
  for (const spec of ['@acme/outils', '@/aide']) assert.deepEqual(place(spec, 'server'), ['server', true], spec);
});

test('un package.json qui ne déclare qu une bibliothèque à portée donne le penchant du projet', (t) => {
  const couche = (dependencies) => analyser(projet(t, { 'package.json': JSON.stringify({ name: 'p', dependencies }), 'src/muet.js': 'export const a = 1;\n' }), { cache: false }).elements.find((e) => e.name === 'muet.js').layer;
  for (const nom of ['@angular/core', '@mui/material', '@sveltejs/kit', '@apollo/client']) assert.equal(couche({ [nom]: '1.0.0' }), 'front', nom);
  for (const nom of ['@nestjs/common', '@aws-sdk/client-s3']) assert.equal(couche({ [nom]: '1.0.0' }), 'server', nom);
});

test('moduleDe : un dossier de langues est le module, au lieu d un secteur par langue', () => {
  const secteur = (chemins) => new Set(chemins.map(moduleDe)).size;
  assert.equal(moduleDe('app/Locale/fr_FR/validators.php'), 'Locale');
  assert.equal(moduleDe('app/Locale/es_ES/validators.php'), 'Locale', 'deux langues, un seul secteur');
  assert.equal(moduleDe('app/Locale/fr_FR.php'), 'Locale');
  assert.equal(secteur(['assets/locales/en/messages.js', 'assets/locales/fr/messages.js', 'assets/locales/de/messages.js']), 1);
  assert.equal(moduleDe('src/i18n/fr.json'), 'i18n');
  // Un dossier de langues à la racine nommait déjà le module ; il le nomme toujours.
  assert.equal(moduleDe('locales/en/a.js'), 'locales');
  // Les gabarits ne changent pas : ils se règlent par une règle « module » de .waferscape.json.
  assert.equal(moduleDe('app/Template/activity/events.php'), 'activity');
});

test('les alias de tsconfig.json sont lus malgré « /* » dans les chaînes, commentaires et virgules finales', (t) => {
  const racine = projet(t, {
    'tsconfig.json': '{\n  // alias\n  "compilerOptions": {\n    "paths": { "*": ["./types/*"], "@/*": ["./app/*"], }, /* fin */\n  },\n  "include": ["**/*.ts"]\n}\n',
    'app/aide.ts': 'export const aide = 1;\n',
    'app/main.ts': "import { aide } from '@/aide';\n",
  });
  assert.deepEqual(liensDe(analyser(racine, { cache: false }), 'app/main.ts'), ['import:aide.ts']);
});

test('les alias viennent aussi d\'un tsconfig étendu, lus depuis le fichier qui les déclare', (t) => {
  const racine = projet(t, {
    'tsconfig.json': '{"extends":["@tsconfig/node22","./config/base"]}',
    'config/base.json': '{"compilerOptions":{"paths":{"#lib/*":["../lib/*"]}}}',
    'jsconfig.json': '{"compilerOptions":{"paths":{"#lib/*":["./ailleurs/*"]}}}',
    'lib/aide.ts': 'export const aide = 1;\n',
    'main.ts': "import { aide } from '#lib/aide';\n",
  });
  assert.deepEqual(liensDe(analyser(racine, { cache: false }), 'main.ts'), ['import:aide.ts']);
});

test('les alias des tsconfig désignés par « references » sont lus, chaque paquet gardant les siens', (t) => {
  const racine = projet(t, {
    'tsconfig.json': '{"files":[],"references":[{"path":"./tsconfig.app.json"},{"path":"packages/a"},{"path":"./packages/b"},{"path":"../dehors"}]}',
    'tsconfig.app.json': '{"compilerOptions":{"paths":{"@zz/*":["./src/*"]}}}',
    'packages/a/tsconfig.json': '{"compilerOptions":{"paths":{"#/*":["./src/*"]}},"references":[{"path":"../../tsconfig.json"}]}',
    'packages/b/tsconfig.json': '{"compilerOptions":{"paths":{"#/*":["./src/*"]}}}',
    'src/util.ts': 'export const u = 1;\n',
    'src/main.ts': "import { u } from '@zz/util';\nimport { v } from '@/util';\n",
    'packages/a/src/aide.ts': 'export const aide = 1;\n',
    'packages/a/src/seul.ts': 'export const seul = 1;\n',
    'packages/b/src/aide.ts': 'export const aide = 2;\n',
    'packages/b/src/main.ts': "import { aide } from '#/aide';\nimport { seul } from '#/seul';\n",
  });
  const modele = analyser(racine, { cache: false });
  assert.deepEqual(liensDe(modele, 'src/main.ts'), ['import:util.ts']);
  const b = modele.elements.find((e) => e.path === 'packages/b/src/main.ts');
  const cibles = modele.links.filter((l) => l.from === b.id).map((l) => modele.elements.find((e) => e.id === l.to).path);
  assert.deepEqual(cibles, ['packages/b/src/aide.ts']);
});

test('« $lib » de SvelteKit désigne le src/lib de l application, sans configuration', (t) => {
  const racine = projet(t, {
    'src/routes/+page.svelte': "<script>\n  import B from '$lib/B.svelte';\n</script>\n<B />\n",
    'src/lib/B.svelte': '<p>b</p>\n',
    'apps/web/src/routes/+page.svelte': "<script>\n  import C from '$lib/C.svelte';\n</script>\n<C />\n",
    'apps/web/src/lib/C.svelte': '<p>c</p>\n',
  });
  const modele = analyser(racine, { cache: false });
  assert.deepEqual(liensDe(modele, 'src/routes/+page.svelte'), ['import:B.svelte']);
  assert.deepEqual(liensDe(modele, 'apps/web/src/routes/+page.svelte'), ['import:C.svelte']);
});

test('langages non lus : dits en tête du bilan, dans les deux langues', (t) => {
  const bilan = (arbre) => {
    const { analysis } = analyser(projet(t, arbre), { cache: false });
    return { fr: analysis.limits, en: analysePour(analysis, 'en').limits, surtout: analysis.mostlyUnread };
  };
  const lus = { 'a.js': 'a()\n', 'b.js': 'b()\n' };
  assert.deepEqual(bilan(lus), { fr: undefined, en: undefined, surtout: undefined });
  assert.deepEqual(bilan({ ...lus, 'x.lua': 'x' }), {
    fr: ['1 fichier Lua non dessiné : Waferscape ne lit pas ce langage.'],
    en: ['1 Lua file not drawn: Waferscape does not read this language.'], surtout: undefined,
  });
  assert.equal(bilan({ ...lus, 'x.lua': 'x', 'y.lua': 'x' }).surtout, undefined, 'à égalité, rien d’alarmant');
  assert.deepEqual(bilan({ ...lus, 'x.go': 'x', 'y.go': 'x', 'z.go': 'x', 'c.min.js': 'c' }), {
    fr: ['3 fichiers Go non dessinés : Waferscape ne lit pas ce langage.', '1 fichier compressé (*.min.js, bundle) ignoré.'],
    en: ['3 Go files not drawn: Waferscape does not read this language.', '1 minified or bundled file skipped.'], surtout: true,
  });
  assert.deepEqual(bilan({ ...lus, 'x.go': 'x', 'y.go': 'x', 'z.java': 'x', 'z.rs': 'x', 'z.c': 'x', 'z.rb': 'x' }), {
    fr: ['6 fichiers non dessinés, dans des langages que Waferscape ne lit pas : Go (2), C/C++ (1), Java (1), autres (2).'],
    en: ['6 files not drawn, in languages Waferscape does not read: Go (2), C/C++ (1), Java (1), other (2).'], surtout: true,
  });
});

test('dossier sans fichier lisible : le modèle le dit et nomme les extensions lues', (t) => {
  const m = analyser(projet(t, { 'LISEZ.md': '# Lisez-moi\n', 'main.go': 'package main\n' }), { cache: false });
  assert.equal(m.elements.length, 0);
  assert.match(m.analysis.empty, /^Rien à dessiner .*\.php, .*\.py, /);
  assert.match(m.analysis.empty, /1 fichier Go non dessiné : Waferscape ne lit pas ce langage\./);
  assert.match(analysePour(m.analysis, 'en').empty, /1 Go file not drawn/);
  assert.equal(m.analysis.limits, undefined, 'dit une seule fois');
});

test('« racine » trop lourde se répartit selon les dossiers sautés ; légère, elle ne bouge pas', (t) => {
  const js = (chemins) => Object.fromEntries(chemins.map((c) => [c, 'export const a = 1;\n']));
  const serie = (dossier, n) => Array.from({ length: n }, (_, i) => `${dossier}/f${i}.js`);
  const modules = (arbre) => Object.fromEntries(analyser(projet(t, arbre), { cache: false }).elements.map((e) => [e.path, e.module]));
  const parType = js([...serie('src/server', 4), ...serie('src/common', 3), ...serie('tests', 3), ...serie('scripts', 2), 'a.js', 'src/b.js']);

  const m = modules(parType);
  assert.equal(m['src/server/f0.js'], 'server');
  assert.equal(m['src/common/f0.js'], 'common');
  assert.equal(m['tests/f0.js'], 'tests');
  assert.equal(m['scripts/f0.js'], MODULE_RACINE, 'deux fichiers ne font pas un secteur');
  assert.equal(m['a.js'], MODULE_RACINE);
  assert.equal(m['src/b.js'], MODULE_RACINE, 'src ne dit rien');

  // Le même code à côté de vrais modules : 14 fichiers sur 44, sous le seuil.
  const metier = modules({ ...parType, ...js([...serie('src/orders', 15), ...serie('src/billing', 15)]) });
  assert.equal(metier['src/server/f0.js'], MODULE_RACINE);
  assert.equal(metier['src/orders/f0.js'], 'orders');

  const regle = modules({ ...parType, '.waferscape.json': '{"rules":[{"path":"src/server/f0.js","module":"noyau"},{"path":"src/server/f1.js","module":"racine"}]}' });
  assert.deepEqual([0, 1, 2].map((i) => regle[`src/server/f${i}.js`]), ['noyau', MODULE_RACINE, MODULE_RACINE], 'la règle garde la main ; il reste deux fichiers à server');
});

test('moduleDeRepli : le type, puis les tests, puis le conteneur parlant', () => {
  for (const [chemin, langue, attendu] of [
    ['lib/screens/a.dart', 'dart', 'screens'],
    ['test/widgets/a.dart', 'dart', 'widgets'],
    ['Assets/_Project/Scripts/a.cs', 'cs', 'Scripts'],
    ['Assets/a.cs', 'cs', ''],
    ['src/server/routes/a.js', 'js', 'server'],
    ['tests/fixtures/a.js', 'js', 'tests'],
    ['src/lib/a.js', 'js', ''],
    ['a.js', 'js', ''],
  ]) assert.equal(moduleDeRepli(chemin, langue), attendu, chemin);
});

test('adresses servies : posées sur les fichiers du serveur, ni sur un test, ni sur un client, et bornées', (t) => {
  const express = (lignes) => `import express from 'express';\nconst app = express();\n${lignes}\n`;
  const m = analyser(projet(t, {
    'src/server/api.js': express("app.get('/api/paniers/:id', f);\napp.post('/api/paniers/:id', f);\napp.get('/api/stock', f);"),
    'src/server/long.js': express(`app.get('/${'a'.repeat(300)}', f);`),
    'src/server/enorme.js': express(Array.from({ length: 700 }, (_, i) => `app.get('/n/${i}', f);`).join('\n')),
    'tests/api.test.js': express("app.get('/faux', f);\nit('x', () => {});"),
    'src/util.js': 'export const double = (n) => n * 2;\n',
  }), { cache: false });
  const adresses = Object.fromEntries(m.elements.map((e) => [e.path, e.routes]));
  assert.deepEqual([...adresses['src/server/api.js']].sort(), ['/api/paniers/:id', '/api/stock'], 'une adresse par verbe ne compte qu’une fois');
  assert.equal(adresses['src/server/enorme.js'].length, 500);
  for (const c of ['src/server/long.js', 'tests/api.test.js', 'src/util.js']) assert.equal(adresses[c], undefined, c);
  assert.ok(!('routes' in element(m, 'src/util.js')), 'champ absent, pas vide');
});
