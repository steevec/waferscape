# Analyser un projet

Waferscape lit un dossier de code et en dessine la ville.
Cette page dit ce qui est lu, comment chaque fichier trouve sa place, comment corriger ce que la
devinette rate, et ce que la ville ne montre pas.

Ce que tu vois reste une **carte déduite** : noms de dossiers, imports, requêtes.
Ce n’est ni une exécution ni un graphe de dépendances complet.

## Lancer l’analyse

Depuis un clone de ce dépôt :

```bash
npm install
node bin/waferscape.js chemin/vers/le-projet
```

Le projet est analysé, puis le terminal dit ce qui sera dessiné et ce qui a été laissé de côté :

```text
Waferscape : http://127.0.0.1:4173/
Projet « waferscape » : 26 fichiers, 0 table, 43 liens (51 ms).
```

Chaque limite atteinte ajoute une ligne sous le bilan (liens au-delà du plafond, fichiers trop gros,
fichiers compressés, tables lues une seule fois…).

Le projet est **analysé de nouveau à chaque chargement de page**.
Un fichier modifié, ajouté ou retiré apparaît dès que tu recharges ; au retour sur la page, un bouton « Le code a changé · Actualiser » le propose.

`npx waferscape <dossier>` lance la même analyse depuis le registre npm, sans cloner le dépôt.

## Ce qui est lu

| Langue | Extensions |
|---|---|
| PHP | `.php`, `.phtml` |
| JavaScript et TypeScript | `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.tsx`, `.mts`, `.cts`, `.vue`, `.svelte` |
| Python | `.py` |
| C# et Razor | `.cs`, `.razor`, `.cshtml` |
| Dart | `.dart` |
| Shell | `.sh`, `.bash`, `.zsh`, `.bats` |
| PowerShell | `.ps1`, `.psm1` |
| Batch | `.bat`, `.cmd` |
| SQL | `.sql` |
| Prisma | `schema.prisma` |
| HTML | `.html`, `.htm` |
| Twig et EJS (pages HTML) | `.twig`, `.ejs` |
| CSS | `.css`, `.scss`, `.less`, `.sass`, `.styl`, `.pcss` |

La casse de l’extension est indifférente. Un nom sans extension comme `js` ou `.js` est ignoré,
alors que `.outil.JS` est lu comme du JavaScript.
Tout autre fichier n’est pas ouvert.
Le code écrit dans un autre langage connu (Go, Java, Rust, Swift, C/C++…) est compté, et
le bilan le dit en premier : « 150 fichiers Go non dessinés : Waferscape ne lit pas ce langage. »
Trois langages sont nommés au plus, les suivants sont additionnés. Ce compte suit les mêmes règles que les
fichiers lus : dossiers tiers, `exclude` et `.gitignore` en sont retirés.
Quand ces fichiers sont plus nombreux que les fichiers lus, la page affiche la phrase sans qu’il faille
déplier « Ce que la ville ne montre pas ».

Quelques fichiers de réglage sont lus à part, pour un seul renseignement chacun :
`.waferscape.json` (réglages de l’analyse), `package.json`, `composer.json` et `pyproject.toml`
(nom du projet), les `package.json` des dossiers de code (paquets du dépôt), `tsconfig.json` et
`jsconfig.json` (alias d’importation ; `verbatimModuleSyntax` pour le premier).

Ne sont jamais parcourus :

- les dossiers de dépendances tierces et de sorties d’outils :
  `.git`, `.hg`, `.svn`, `node_modules`, `vendor`, `bower_components`, `third_party`, `__pypackages__`,
  `.venv`, `venv`, `dist`, `build`, `out`, `coverage`, `.next`, `.nuxt`, `.svelte`, `.angular`, `.output`,
  `.vercel`, `.netlify`, `.cache`, `.parcel-cache`, `.turbo`, `.pytest_cache`, `.mypy_cache`, `.ruff_cache`,
  `.tox`, `__pycache__`, `.idea`, `.vscode`, `.waferscape-cache` ;
- les bibliothèques recopiées reconnues par leur dossier et un fichier caractéristique (voir ci-dessous) ;
- dans un dépôt git, ce que les `.gitignore` du projet écartent (voir plus bas) ;
- les fichiers compressés (`*.min.js`, `*.bundle.js`, `*.chunk.js`, `*.packed.js`), quelle que soit la casse ;
- les fichiers C# écrits par un outil : dossiers `obj/` et `Library/PackageCache/`, `*.g.cs`, `*.g.i.cs`,
  `*.designer.cs`, `*.generated.cs` ; le bilan les compte ;
- les fichiers Dart écrits par un outil, comptés de même : `*.g.dart`, `*.freezed.dart`, `*.mocks.dart`, `*.pb.dart`…,
  `firebase_options.dart`, les dossiers `.dart_tool/`, `lib/gen/`, `l10n/gen/` et `lib/**/generated/` ;
- les fichiers de plus de 2 Mo ;
- au-delà de 50 000 fichiers : le parcours s’arrête, le bilan le dit ;
- les liens symboliques et jonctions, qui ne sont pas suivis ;
- les fichiers vides ou binaires, qui n’entrent pas dans la ville.

Aucun fichier du projet n’est modifié, hors le dossier de cache (voir plus bas).

### Les bibliothèques recopiées

Hors de `vendor/`, l’analyseur écarte un dossier seulement si son nom et un fichier caractéristique
concordent, sans tenir compte des majuscules. Un dossier `phpmailer/` qui contient seulement ton
`envoi.php` reste visible. Une signature ignorée par Git ne suffit pas.

| Dossier | Fichier attendu dans ce dossier, sauf indication contraire |
|---|---|
| CKEditor | `ckeditor.js` |
| PHPExcel | `Autoloader.php` ou `PHPExcel.php` à côté du dossier |
| PHPMailer | `class.phpmailer.php`, `PHPMailer.php` ou `src/PHPMailer.php` |
| getID3 | `getid3.php` |
| TinyMCE | `tinymce.js` ou `tinymce.min.js` |
| TCPDF | `tcpdf.php` |
| FPDF | `fpdf.php` |
| mPDF | `mpdf.php` ou `src/Mpdf.php` |

Le bilan compte les dossiers écartés et nomme chaque bibliothèque une fois. Seul le contenu du
dossier sort de la ville, avec les liens qui le concernent. Le fichier voisin `PHPExcel.php` reste
donc visible. Ajoute `"includeLibraries": true` dans `.waferscape.json` pour retrouver ces dossiers.
Les autres filtres restent actifs, notamment `vendor/`, `exclude` et les fichiers compressés.

### Le `.gitignore` du projet

Quand le dossier analysé est un dépôt git (ou un de ses sous-dossiers), la ville ne montre que la liste
de `git ls-files --cached --others --exclude-standard` : les fichiers suivis, même si un motif les
désigne, et les fichiers non suivis qu’aucun `.gitignore`, `.git/info/exclude` ni fichier d’exclusions
global n’écarte. Un dossier où git ne garde aucun fichier n’est pas ouvert : de grosses données ignorées
ne ralentissent pas l’analyse. Le bilan donne donc deux comptes : les dossiers non parcourus (sans dire
ce qu’ils contiennent) et, dans les dossiers parcourus, les fichiers de code écartés. Un sous-module ou
un dépôt imbriqué non ignoré suit ses propres règles.

Tout est parcouru, comme hors d’un dépôt, quand git est absent ou ne répond pas en 10 secondes, quand
le dépôt qui contient le dossier ignore ce dossier en entier, ou quand la liste est vide.
`"gitignore": false` dans `.waferscape.json` montre aussi ce que git écarte.

### Les fichiers modifiés

`git status` donne les fichiers modifiés, ajoutés ou non suivis depuis le dernier commit : leur élément
porte `modified: true`, et la légende gagne une ligne « Modifiés ». Un fichier renommé compte sous son
nouveau nom ; un fichier supprimé n’a pas de bâtiment ; une table n’est jamais marquée. Un sous-module ou un
dépôt imbriqué répond pour ses propres fichiers (la racine seule est interrogée avec `"gitignore": false`).
L’état est relu à chaque chargement de page, hors du cache, sans rien écrire dans le dépôt. Les filtres
(`filter.<nom>.clean`, `.process`) que le `.git/config` du dépôt déclare lui-même ne sont pas lancés : le
dossier analysé n’est pas forcément de confiance. Quand git est absent, échoue ou dépasse 10 secondes,
rien n’est marqué.

### Les fichiers souvent modifiés

`git log` donne le nombre de commits des 12 derniers mois, hors fusions, qui ont modifié chaque fichier : leur
élément porte `commits`, que lisent la fiche et « Par où commencer ». Créer un fichier n’est pas le modifier. Mêmes
dépôts et mêmes précautions que pour les fichiers modifiés ; aucun auteur n’est lu. Limites : un fichier renommé ou
déplacé repart de zéro, et un clone superficiel (`--depth`) ne connaît que ses derniers commits. Au-delà de
5 secondes, la ville s’ouvre sans ce compte. Un fichier jamais modifié sur la période ne porte rien.

## La place de chaque fichier

Chaque fichier devient un bâtiment avec une **couche** (son anneau), un **genre** (sa forme) et un
**module** (son secteur angulaire).

| Couche | Ce qu’elle porte | Genres |
|---|---|---|
| `interface` | la page d’entrée (le cœur de la ville) et les pages HTML | `entry`, `page` |
| `front` | ce qui tourne dans le navigateur | `page`, `component`, `style`, `functions`, `test` |
| `server` | ce qui tourne sur le serveur | `routes`, `class`, `functions`, `test` |
| `data` | l’accès aux données | `model` |
| `database` | les tables, les fichiers `.sql` et les schémas Prisma | `table`, `model` |

Hauteur et emprise suivent le nombre de lignes.
Le nombre d’annexes (ailettes, panneaux, antennes) suit la **complexité** : de 0 à 1, en échelle
logarithmique, d’après les décisions du fichier (20 donnent 0,46, 200 donnent 0,80, 600 et plus donnent 1).
Pour une page, ce sont ses balises ; pour une feuille de style, ses règles ; pour un script SQL, ses instructions.

### Deux devinettes, dans cet ordre : le dossier, puis le contenu

**HTML** va dans `interface`, **CSS** dans `front`, un fichier **SQL** dans `database` ; c’est réglé par
l’extension.

**Un test** garde la couche de son dossier, avec le genre `test` : un dossier de tests parmi les deux
derniers (`tests`, `test`, `__tests__`, `spec`, `e2e`, `phpunit`, `cypress`…), ou un nom de fichier
(`*.test.js`, `*.spec.ts`, `*Test.php`, `test_*.py`), ou assez de cas de test repérés dans le fichier.

**Python** (toujours côté serveur) :

- `data` / `model` : un dossier de modèles, un fichier `models.py`, `schema.py`, l’import d’un ORM
  (`sqlalchemy`, `django.db`, `peewee`…) ou au moins deux requêtes ;
- `server` / `routes` : `urls.py`, `routes.py`, `views.py`, `api.py`, ou un dossier `api`, `controllers` ;
- `server` / `functions` : aucune classe, ou plus de fonctions que de classes et de méthodes réunies (une
  fonction écrite dans une autre ne compte pas) ;
- `server` / `class` sinon.

**PHP** :

- `interface` / `page` : une vue, c’est-à-dire du HTML hors des balises PHP (au moins trois balises et
  20 % du fichier hors PHP, ou une seule balise dans un dossier `views`, `templates`…) ;
- `server` / `routes` : un dossier `routes` ou `router`, ou au moins deux routes sans classe ;
- `data` / `model` : une classe mère qui est un modèle (`Model`, `ModelBase`, `Eloquent`, `Entity`…), un
  dossier ou un fichier de modèles, ou au moins deux requêtes ;
- `server` / `class` ou `functions`, avec la même règle qu’en Python.

**C#** :

- `server` / `test` : un dossier qui finit par `test` ou `tests` (`Tests`, `Shop.UnitTests`), un nom en
  `…Tests.cs`, ou une méthode de test (`[Test]`, `[Fact]`, `[TestMethod]`…) ;
- `server` / `routes` : une action `[HttpGet]`, un `MapGet`, ou une classe mère de contrôleur ;
- `data` / `model` : une classe mère `DbContext`, `Migration` ou `ScriptableObject`, au moins deux requêtes, ou un
  dossier `Data`, `Models`, `Entities`, `Persistence`… ;
- `front` / `component` : un écran (`Window`, `Page`, `ComponentBase`…, `.xaml.cs`, `.razor.cs`) ou une
  classe dans un dossier `UI`, `Views`, `Widgets`… ;
- `server` / `class` avec un type déclaré, `functions` sinon.

**Razor** (`.razor`, `.cshtml`), après le même test de dossier que C# :

- `interface` / `page` : un écran qui a une adresse (`@page`, `[Route]`), ou une vue qu’un contrôleur rend (dans
  `Views`, hors de `Shared` et de `Components`, sans `_` devant son nom) ;
- `front` / `component` : tout le reste, `_Imports.razor` et `_ViewStart.cshtml` compris.

**Dart et Flutter** :

- `server` / `test` : un nom en `_test.dart`, un dossier `test` ou `integration_test`, ou un appel à `test(…)`,
  `testWidgets(…)` dans un fichier qui importe une bibliothèque de tests ;
- `server` / `routes` : des routes de `shelf_router` ;
- `front` / `page` : un widget dans un dossier `screens`, `pages`, `views`, ou nommé `…_screen.dart`, `…Page`… ;
- `front` / `component` : un autre widget, un `State`, un `CustomPainter`, un composant de Flame, ou une classe
  dans un dossier `widgets`, `components`, `ui`… ;
- `data` / `model` : un dossier `models`, `data`, `repositories`…, une table Drift, ou au moins deux requêtes ;
- `server` / `class` avec un type déclaré, `functions` sinon.

**Shell, PowerShell et Batch** : `server` / `test` pour un fichier `.bats` ou `.Tests.ps1`, un nom comme `test-envoi.sh`, un
dossier de tests, ou des blocs `Describe` et `It` de Pester ;
`server` / `functions` sinon. Un script ne compte pas dans la majorité qui place un JavaScript sans indice
(ci-dessous) : un outil de construction peut se trouver à côté du code du navigateur.

**JavaScript et TypeScript** : le dossier le plus profond qui parle l’emporte (`client`, `components`,
`pages`, `views`, `public` → navigateur ; `server`, `services`, `controllers`, `api`, `bin` → serveur ;
`models`, `db`, `migrations` → données).
Un dossier serveur qui touche au DOM ou aux événements repart côté navigateur.
Sans dossier parlant, l’extension tranche (`.jsx`, `.tsx`, `.vue`, `.svelte`), sinon un score :
chaque import compte pour 2 (`react`, `vue`, `svelte` → navigateur ; `express`, `koa`, `node:fs` →
serveur), le DOM, les événements et les requêtes HTTP pour 1 côté navigateur, les routes et le SQL
pour 1 côté serveur.
À égalité, le fichier suit le **penchant du projet** : navigateur si `package.json` déclare une
bibliothèque d’interface, serveur s’il existe sans en déclarer, navigateur sinon.
Il est alors marqué indécis et suit la **majorité de son module**.

Côté navigateur : `component` (fichier `.vue`, `.svelte`, ou composant repéré), `page` (dossier `pages`,
`views`, ou nom `index`, `app`, `main`, `page`, `home`), `functions` sinon.
Côté serveur : `routes` (dossier `routes`, `router`, `api`, `controllers`, ou au moins trois routes),
`model` (dossier de données, au moins deux requêtes, ou import d’un pilote de base), puis `class` ou
`functions`, avec la même règle qu’en Python : une classe d’erreur à côté de dix fonctions donne `functions`.

### La page d’entrée

Elle devient le cœur de la ville, en tête des éléments.
C’est le fichier auquel une règle donne le genre `entry` ; sinon le plus proche de la racine parmi
`index.html`, `index.htm`, `index.php`, `index.vue`, `index.jsx`, `index.tsx`, `index.js`, `index.ts`,
`app.py`, `main.py`, `manage.py`, `wsgi.py`, `app.js`, `server.js`, `main.js`.
À défaut, `Program.cs` ou `main.dart`.
Un projet sans aucune de ces entrées n’a pas de cœur.

Un serveur ou un script peut ainsi se retrouver au cœur sans être une page. Dans le modèle, il y prend
la couche `interface` et le genre `entry`, et le champ `role` (`{ "layer": …, "kind": … }`) garde ce
qu’il est. Sa fiche, ses traits et ses liens `http` suivent ce rôle : « Serveur », « Routes / API (au
cœur de la ville) ». Une page d’entrée n’a pas de champ `role`.

### Le module

Le **premier dossier qui nomme quelque chose** dans le projet.
Ne comptent pas :

- les dossiers qui rangent sans nommer (`src`, `app`, `lib`, `tests`, `bin`, `scripts`, `docs`…) ;
- les dossiers de tests ;
- à partir du second niveau, les dossiers qui rangent par type (`components`, `pages`, `views`,
  `controllers`, `models`, `services`, `utils`…) ;
- pour les fichiers C#, les dossiers habituels d’Unity (`Assets`, `_Project`, `Runtime`, `Editor`, `EditMode`…) ;
- pour les fichiers Dart, `features`, `screens`, `widgets`, `presentation`, `domain`, `data`…

Un dossier de langues (`lang`, `locales`, `i18n`) nomme le module, à tous les niveaux :
ses sous-dossiers, une langue chacun, ne font pas un secteur par langue.

Sans aucun dossier parlant, le fichier appartient au module `racine`.

Quand `racine` tient **plus de 40 % des fichiers** (projet rangé par type), ses fichiers se répartissent
d’après un dossier sauté : le premier qui range par type (`src/server/a.js` → `server`,
`lib/screens/a.dart` → `screens`), sinon le dossier de tests (`tests`), sinon le dernier conteneur qui
dit quelque chose (`scripts`, `common`, `docs`). Restent dans `racine` les fichiers sans dossier ou
directement sous `src`, `lib`…, et les noms qui ne réuniraient pas 3 fichiers. Un module imposé par
`.waferscape.json` ne bouge pas.

Deux noms égaux à la casse près (`Analytic` et `analytic`) forment **un seul module** : l’étiquette du
secteur est en capitales, ils s’y liraient pareil. Le nom gardé est celui d’une règle de
`.waferscape.json`, sinon celui qui compte le plus de fichiers.

`src/auth/Login.vue` → `auth` ; `packages/compiler-core/src/parser.ts` → `compiler-core` ;
`app/Domain/Billing/Invoice.php` → `Domain` ;
`lib/util.js` et `app/Http/Controllers/UserController.php` → `racine` (il ne reste que des dossiers
qui rangent).

### Les tables

Une table devient un bâtiment sur le disque central, dans l’anneau `database`.
Sa hauteur suit son nombre de colonnes.

Une table existe si un fichier du projet la **déclare** (`CREATE TABLE` ou déclaration ORM),
l’**écrit**, la **joint**, ou si **deux fichiers au moins** la lisent.
Un fichier de test ne fait exister aucune table : il en cite pour ses exemples.
Si un seul fichier la lit et qu’aucun autre critère n’est rempli, le bilan la compte parmi les tables écartées.

Les noms de tables sont comparés sans tenir compte de la casse. Le nom affiché reprend la graphie
de la dernière déclaration dans l’ordre des chemins ou, à défaut, la première rencontrée.
`DROP TABLE` conserve un lien vers une table dessinée sans compter comme lecture ni écriture.
`TRUNCATE` compte comme une écriture.

Son secteur : celui du module de même nom que son préfixe (`user` pour `user_profile`), sinon celui qui
la cite le plus, sinon `racine`.

### Déclarations ORM

Le fichier qui déclare une table lui est relié même sans requête SQL. Quatre formes sont reconnues.

- **Laravel** — `Schema::create('ventes', function (Blueprint $table) { … })`.
  L’analyseur compte les appels de colonne, dont `id()` et les deux colonnes de `timestamps()`.
  Il suit `foreign('…')->references('…')->on('clients')` et `foreignId('client_id')->constrained()`.
  Sans cible explicite, il estime le pluriel anglais régulier (`clients`).
- **Doctrine** — une classe PHP portant `#[ORM\Entity]` donne une table. Son nom vient de
  `#[ORM\Table(name: 'ventes')]` ou du nom de la classe (`BonLivraison` → `bon_livraison`).
  Seules les colonnes explicites `Column` et `JoinColumn` sont comptées. Pour `ManyToOne` et
  `OneToOne` sans `mappedBy`, la clé étrangère vise l’entité indiquée par `targetEntity` ou,
  à défaut, par le type de la propriété. Les alias de `use` et les espaces de noms permettent
  de retrouver sa table dans un autre fichier.
- **Django** — une classe qui hérite directement de `models.Model` donne une table, sauf si
  `Meta.abstract = True`. Le nom vient de `Meta.db_table` ou du dossier de l’application et de la
  classe en minuscules (`app/models.py`, classe `Client` → `app_client`). À la racine, le préfixe
  par défaut est `app`. Les champs `models.*Field` déclarés comptent, sauf `ManyToManyField`.
  `ForeignKey` et `OneToOneField` suivent aussi les références de la forme `'application.Classe'`.
- **Prisma** — chaque `model` de `schema.prisma` donne une table, renommée par `@@map`.
  Les champs sont lus ligne par ligne. Un champ de type modèle ne compte pas comme colonne.
  La clé part du côté qui indique `@relation(fields: …)`.

L’analyse reste statique. Elle ne rejoue pas les migrations, ne déduit pas les colonnes héritées
ou implicites de Django et ne suit pas les appels de l’application aux modèles.

## Les liens

Un lien est un tube entre deux bâtiments.
Sept natures :

| Nature | Ce qui le crée |
|---|---|
| `include` | une page (HTML ou PHP) charge un script ou une feuille de style ; un `include` ou `require` PHP ; un gabarit Blade, Django, Jinja, Twig ou EJS ; un `source` ou « `.` » de Shell, un `load` de Bats ; un « `.` » de PowerShell ; une vue partielle, une mise en page, un script ou une feuille de style qu’un écran Razor nomme |
| `import` | un import JS/TS, y compris dans un script en ligne d’une page HTML ou PHP ; un import Python ; une classe PHP employée (`use`, espace de noms) ; un type C# employé, un morceau de classe `partial`, un composant Blazor posé dans une balise ; un `import`, `export` ou `part` de Dart ; un `Import-Module` ou `using module` de PowerShell ; un `@import`, `@use` ou `@forward` d’une feuille de style |
| `http` | une adresse demandée par un écran (un lien, un `fetch`, une adresse en clair) qui mène à une route déclarée ou à un fichier servi |
| `call` | une fonction PHP définie dans le projet et appelée ailleurs ; un fichier du projet lancé par un script Shell, PowerShell ou Batch |
| `path` | un fichier du projet désigné en JS/TS ou en Python par un chemin écrit en clair, depuis le dossier du script ou, en JS/TS, depuis la racine du projet : page servie, script lancé, fichier relu par un test |
| `sql` | un fichier qui cite une table dessinée |
| `fk` | une clé étrangère entre deux tables dessinées |

**Un seul lien par paire de bâtiments** : quand deux natures se rencontrent, la plus structurante
gagne, dans l’ordre du tableau.

**Gabarits.** Le lien part du fichier qui affiche, étend ou inclut le gabarit.

- Laravel cherche `view('pages.home')`, `View::make` et `response()->view` sous
  `resources/views/` (ici `pages/home.blade.php`). Blade suit `@extends`, `@include`, `@includeIf`,
  le deuxième argument de `@includeWhen` et `@includeUnless`, les candidats de `@includeFirst`,
  `@each` et `@component`. La balise `<x-menu.item />` désigne `components/menu/item.blade.php`.
- En Python, `render(request, 'pages/home.html')`, `TemplateResponse`, `render_template`,
  `get_template`, `render_to_string` et `template_name` désignent des fichiers sous `templates/`.
  Les pages HTML peuvent à leur tour les citer par `extends`, `include`, `import` ou `from`.
- Symfony cherche les noms en `.twig` de `->render()`, `->renderView()` et `#[Template('…')]`
  sous `templates/`. Twig suit `extends`, `include`, `embed`, `import`, `from` et la fonction `include()`.
- Express cherche `res.render('blog/page')` ou `response.render('blog/page.ejs')` sous
  `views/blog/page.ejs`. Dans une vue EJS, `<%- include('../menu') %>` désigne ici `views/menu.ejs`.
- Twig et EJS ont chacun leur filtre de langue. Le décompte HTML ignore le code des gabarits.
  Seuls les noms littéraux sont suivis, sans interpréter les dossiers configurés par l’application.
- Si le même nom existe dans plusieurs applications, la racine la plus proche qui contient
  le fichier appelant l’emporte. Sans correspondance locale, le nom doit être unique.

Les adresses sont résolues **sans toucher au disque** : le chemin tel quel, puis sans tenir compte de la
casse, puis avec chaque extension, puis son `index`.
Sont compris : `./x` et `../x`, les alias de `tsconfig.json` ou `jsconfig.json` (`paths`, y compris ceux des
configurations étendues ou désignées par `references` ; un paquet référencé garde les siens), `@/` et `~/`
pour `src/` quand rien ne les déclare, `$lib` pour le `src/lib/` d’une application SvelteKit, les
racines web (`public/`, `static/`, `www/`, `web/`, `webroot/`, `htdocs/`, `assets/`, `resources/`).

Le lien `path` suit `path.join(__dirname, 'a', 'b.html')` (ou `path.resolve`, ou `import.meta.dirname`),
`__dirname + '/a.py'` et `new URL('./a.js', import.meta.url)`. Le chemin doit nommer le fichier entier, extension
comprise : un dossier ou un morceau variable ne donnent aucun lien. Ce n’est pas un import : il n’entre jamais dans une boucle, même écrit dans un `require(…)`.

Il suit aussi un chemin écrit depuis la racine du projet : une chaîne entière (`['node', 'src/x/traiter.js']`), ou
des morceaux joints à une base inconnue (`path.join(RACINE, 'src', 'x.js')`). La chaîne doit porter au moins un dossier
et désigner exactement un fichier analysé, casse comprise ; `path.join(RACINE, 'a.js')`, trop vague, ne donne aucun lien.
Rien n’est relié ainsi depuis un test, qui relit souvent un source sans en dépendre, ni depuis un fichier de réglage
(`*.config.js`), qui énumère des fichiers.

`importScripts('x.js')`, dans un worker, est un `import` relatif au fichier.

En Python, il suit `os.path.join(os.path.dirname(__file__), 'a', 'b.sh')`, `Path(__file__).parent / 'a/b.html'`,
`.parents[1]`, `.joinpath(…)`, `.with_name('x.py')` et `.with_suffix('.sql')`, où qu’ils soient écrits
(`open`, `subprocess`, `spec_from_file_location`…). Une variable affectée dans le fichier (`ICI = Path(__file__).parent`)
est suivie, sauf si elle peut valoir autre chose : deux valeurs différentes, un paramètre ou une variable de boucle du
même nom. Un chemin absolu écrit en dur ne donne un lien que s’il est sous la racine du projet analysé. Un morceau
inconnu, une chaîne `f'{ICI}/x.py'` : aucun lien.

Une page peut charger un script ou une feuille de style depuis un dossier maison (`/ui/x.js`, servi depuis
`src/server/ui/`). Quand aucune racine web ne répond, l’adresse absolue de la balise mène au fichier dont le
chemin **finit par elle en entier**. Plusieurs fichiers possibles : celui qui partage le plus de dossiers avec
la page ; à égalité, pas de lien. Les autres adresses (`fetch`, liens, chaînes) n’ont pas ce repli.

Côté serveur JS/TS, une **route** est lue sous ces formes : `app.get('/x', …)`, `@Get('/x')`, `path: '/x'`, le verbe en
premier quel que soit le nom de la méthode (`routeur.ajouter('GET', '/x', …)` ; `null` ou `'*'` pour tous les verbes, si la
même méthode reçoit ailleurs un verbe), `.route({ method: 'GET', url: '/x' })`, et la comparaison à la main
(`pathname === '/x'`, ou une variable tirée de l’adresse de la requête) dans un fichier qui appelle `createServer`.
Un appel sortant n’est pas une route : `xhr.open('GET', '/x')`, `client.request(…)`, `http.get({ host, path: '/x' })`,
un appel dont la réponse est attendue ou gardée. Un fichier de test ne répond à aucune page.
Un `fetch` écrit en clair peut viser une route courte (`/etat`) ou relative (`./api/model`, lue depuis la racine du site).

Dans une page PHP ou HTML, `fetch('ajax/save.php')` et `<form action="ajax/save.php">` cherchent le fichier
dans le dossier de la page. Pour un script chargé par `<script src="…">`, l’analyseur essaie les dossiers des
pages qui le chargent, la racine du projet et les racines web. Deux fichiers possibles rendent le lien ambigu,
donc aucun n’est retenu. Une adresse commençant par `/` part uniquement des racines web, dont celle du projet.

La même règle vaut pour `$.ajax({url: …})`, `$.post`, `$.get`, `$.getJSON`, `xhr.open(verbe, …)` et Axios.
Une route déclarée reste prioritaire. Sinon, le fichier doit exister sous son nom exact (`.php` ou `.phtml`),
sans les paramètres ni le fragment. Une chaîne relative isolée ne suffit pas à créer un lien HTTP.
Les scripts intégrés aux pages PHP alimentent les compteurs d’appels réseau, d’événements et d’accès au DOM.
Leurs fonctions et branchements restent hors du calcul de complexité du PHP.

Les liens HTTP, la recherche et la fiche utilisent l’adresse complète quand le préfixe du routeur est écrit en clair.

- FastAPI additionne le préfixe de `include_router` et celui de `APIRouter`. Avec `app.include_router(x.router, prefix="/v1")`,
  `router = APIRouter(prefix="/clients")` et `@router.get("/ping")`, la page appelle `/v1/clients/ping`.
- Flask utilise le `url_prefix` de `Blueprint`, sauf si `register_blueprint` en indique un autre, qui le remplace.
- Express reconnaît `app.use('/clients', require('./routes/clients'))` et le même montage avec un nom importé
  par `import` ou `require`. Les routes `/` et `/:id` deviennent `/clients` et `/clients/:id`.
  Une chaîne comme `router.route('/items').get(lire).post(creer)` déclare une seule adresse.
- NestJS combine `@Controller('cats')` ou `@Controller({ path: 'cats' })` avec les décorateurs
  `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete` et `@All` de la classe. Ainsi, `@Get()` et `@Get(':id')`
  donnent `/cats` et `/cats/:id`.
- Koa et Hono utilisent le préfixe du routeur local. Avec `new Router({ prefix: '/v1' })`
  ou `new Hono().basePath('/v1')`, la route `/x` devient `/v1/x`.

Les montages directs entre fichiers sont résolus à partir des imports. Deux montages explicites donnent deux adresses.
Pour FastAPI, Flask, Express, Koa et Hono, un préfixe calculé ou un import ambigu laisse le chemin local inchangé.
Les montages en cascade ne sont pas suivis.

En PHP, Symfony peut préfixer une classe avec `#[Route('/admin')]`. Sur ses méthodes,
`#[Route(path: 'pages')]` donne alors `/admin/pages` et `#[Route('')]` donne `/admin`.
Les attributs répétés ou groupés sont lus ensemble. Le préfixe seul ne compte comme route que
pour un contrôleur invocable (`__invoke`) sans route de méthode. Les chemins calculés ou traduits
par tableau sont ignorés, ainsi que les anciennes annotations en commentaire (`@Route`, `@ORM\Table`).

En PHP, `Route::get('pages', …)` donne `/pages`. Un groupe Laravel sans préfixe conserve cette adresse.
Les préfixes de `Route::prefix('admin')`, de `Route::group(['prefix' => 'admin'], …)` et des groupes Slim
`$app->group('/admin', …)` se cumulent quand les groupes sont imbriqués. Un préfixe calculé écarte les routes du groupe.
`Route::resource('photos', …)` et `Route::apiResource('photos', …)` donnent `/photos` et `/photos/{photo}`.
Le singulier est approximatif pour les pluriels irréguliers. Les options de personnalisation et les ressources imbriquées
ne sont pas interprétées. Plusieurs verbes sur une même adresse ne comptent qu’une fois par fichier.

Un fournisseur dans `app/` ou `bootstrap/` peut monter un fichier par `->group(base_path('routes/api.php'))`
ou par `require base_path('routes/api.php')` dans le groupe. Le préfixe explicite s’applique alors à ce fichier.
Sans ce montage, les chemins restent locaux, même si le framework ajoute implicitement `/api`.

L’emplacement du fichier donne aussi son adresse si ses exports confirment son rôle. La dernière racine
correspondante est retenue, y compris dans un dépôt qui réunit plusieurs applications.

| Convention | Export attendu | Exemple de fichier | Adresse |
|---|---|---|---|
| Next.js App Router | méthode HTTP nommée, comme `GET` ou `POST` | `src/app/(admin)/@panel/api/users/[id]/route.ts` | `/api/users/{id}` |
| Next.js Pages API | export par défaut | `pages/api/users/index.js` | `/api/users` |
| SvelteKit | méthode HTTP nommée | `src/routes/(admin)/status/+server.ts` | `/status` |

Les groupes `(nom)` et les emplacements parallèles `@nom` de l’App Router ne figurent pas dans l’adresse.
Un paramètre `[id]` occupe un segment. En fin de route, `[...x]` et `[[...x]]` apparaissent sous la forme
`*`. Avec Next.js, seul le second accepte aussi le chemin sans segment supplémentaire. Une adresse exacte
l’emporte sur un paramètre ou un joker. Ces routes alimentent les liens HTTP, la recherche et la fiche.

En Python, `from pkg import a, b` ajoute une référence par nom résolu. Chaque nom pointe vers son
sous-module (`pkg/a.py`) ou son sous-paquet (`pkg/a/__init__.py`). Les autres noms comptent pour
`pkg.py` ou `pkg/__init__.py`. Un `__init__.py` vide est absent de la ville et ne reçoit aucun lien.

**C#** : un `using` cite un espace de noms, pas un fichier. Le lien vient donc du **type employé** : classe
mère, champ, paramètre, `new`, argument générique, attribut, conversion, `Type.Membre`. Il est cherché dans
l’espace de noms du fichier, puis dans ceux qui le contiennent et ceux de ses `using`. Un `global using`
vaut pour le dossier du fichier qui l’écrit. Deux fichiers possibles : pas de lien. Une classe `partial`
mène au fichier qui porte son nom (`Carte.cs` plutôt que `Carte.Rendu.cs`), et à aucun s’il n’existe pas.
Chaque autre morceau (`Carte.Rendu.cs`) mène lui aussi à ce fichier. Le retour n’existe que si un type déclaré
seulement dans le morceau est employé ailleurs : la boucle est alors possible.
Les fichiers C# n’ont pas d’ordre de chargement : seuls l’héritage (classe mère ou interface) et les morceaux d’une
classe `partial` font un lien fort. Tout autre emploi d’un type, contrainte `where` comprise, est `deferred`, comme un
`import type` : la fiche dit alors si la boucle tient encore sans lui.

**Razor** se lit avec C#, et cherche ses types de la même façon : `@inject`, `@model`, `@inherits`, `@using`, blocs
`@code` et expressions `@…`. S’y ajoutent les composants posés dans les balises (`<Panier />`), les vues nommées
(`<partial name>`, `Html.PartialAsync`, `Layout`), les fichiers de `wwwroot/` et le code associé (`X.razor.cs`).
Les `@using` de `_Imports.razor` et de `_ViewImports.cshtml` valent pour leur dossier. L’espace de noms d’un
composant est son `@namespace`, à défaut le `<RootNamespace>` ou le nom du `.csproj`, suivi de ses sous-dossiers.

**Dart** : `import`, `export` et `part` citent un fichier, depuis le dossier de celui qui les écrit ou par
`package:nom/…`, qui mène au dossier `lib/` du paquet de ce nom (lu dans les `pubspec.yaml` du projet). Deux
paquets du même nom : celui qui contient le fichier, sinon aucun lien. Un import conditionnel relie toutes ses
variantes, `show a, b` compte deux références. `dart:…` et les paquets externes restent sans lien.

**Shell** : un script mène à ceux qu’il inclut (`source x`, `. x`) et aux fichiers qu’il lance, dans toute langue
lue : `./x.sh`, `bash x.sh`, `python x.py`, `pytest x.py`, `node x.js`, `php x.php`, `blender --python x.py`,
y compris derrière `exec`, `sudo`, `env`, `timeout`, `npx`, `uv run`… Le chemin doit être écrit en clair, ou partir
du dossier du script (`$(dirname "$0")`, `${BASH_SOURCE[0]%/*}`, `$(cd … && pwd)`, ou une variable qui n’a reçu
que cette valeur). Les `cd` sont suivis. Un chemin relatif est cherché dans le dossier du script et dans chaque
dossier au-dessus, jusqu’à la racine ; deux fichiers possibles : pas de lien. Un chemin cité dans un message, un
commentaire ou un heredoc n’est pas un appel.

**PowerShell** : mêmes règles, avec ou sans majuscules. Un script mène à ceux qu’il inclut (`. .\x.ps1`), aux
modules qu’il charge par leur chemin (`Import-Module .\x.psm1`, `using module`) et aux fichiers qu’il lance :
`& "$PSScriptRoot\x.ps1"`, `.\x.ps1`, `python x.py`, `powershell -File x.ps1`, `Start-Process`, `Start-Job -FilePath`,
`New-ScheduledTaskAction`. Le dossier du script se lit dans `$PSScriptRoot`, `$PSCommandPath` ou
`$MyInvocation.MyCommand.Path`, à travers `Split-Path`, `Join-Path`, `Resolve-Path`, `[IO.Path]::Combine`, `+` et une
variable qui n’a reçu qu’une valeur. `Set-Location` et `Push-Location` sont suivis. Un chemin absolu compte s’il
tombe dans le projet. Un test Pester mène au script dont il tire le nom du sien (`x.Tests.ps1` → `x.ps1`).

**Batch** : mêmes règles, avec ou sans majuscules. Un script mène aux fichiers qu’il lance : `call x.bat`, `call x`,
`x.cmd`, `start "" x.bat`, `cmd /c x.bat`, `python x.py`, `powershell -File x.ps1`, y compris derrière un `if`, un `for … do`
ou dans la commande que lit un `for /f`. Le dossier du script se lit dans `%~dp0`, `%~f0`, `%~dpn0`, à travers `%%~fI`
et une variable qui n’a reçu qu’une valeur. `cd`, `pushd` et `popd` sont suivis, un chemin absolu aussi s’il tombe dans
le projet. Une étiquette compte comme une fonction si un `call :nom` l’appelle.

**Composants** : dans un `.vue` ou un `.svelte`, le `src` d’un `<script>`, d’un `<style>` ou d’un
`<template>` hors commentaire relie le composant au fichier à part. Une adresse distante reste sans lien.

**Feuilles de style** : `@import` (CSS, SCSS, Sass, Less), `@use` et `@forward`, y compris dans les blocs
`<style>` des `.vue` et `.svelte`. L’adresse est cherchée depuis le dossier du fichier, avec les extensions de
style, les partiels `_nom` de Sass et l’index du dossier, puis parmi les alias et les paquets du dépôt.
Une adresse distante, un module `sass:…` et un paquet externe restent sans lien ; les dossiers de
recherche déclarés à l’outil de compilation (`loadPaths`, `includePaths`) ne sont pas lus.

**Monorepos** : un import qui nomme un autre paquet du dépôt (`@acme/core`, `@acme/core/outils`) mène à
son fichier, d’après le `name` de chaque `package.json` puis son `exports` (ou `source`, `main`, `module`,
`types`), sinon `src/index` ou `index`. Une entrée qui nomme une sortie de compilation (`dist/`, `lib/`…)
est cherchée dans `src/`. Les imports `#…` suivent le champ `imports` du `package.json` le plus proche.
`workspaces` et `pnpm-workspace.yaml` ne sont pas lus. Un nom qu’aucun `package.json` du projet ne porte
reste un paquet externe, sans lien.

### Le plafond de 2 000 liens

La visionneuse dessine un tube par lien : au-delà, elle rame.
Le plafond se prend sur ce qui est dessiné : au-delà de 400 éléments, les fichiers sont d’abord
regroupés en bâtiments, et ce sont les liens entre bâtiments qui comptent. Le modèle garde tous les
liens : la fiche d’un bâtiment et « Isoler ses liens » s’appuient sur la liste entière.
Chaque nature garde donc sa part, servie tour à tour, la plus importante d’abord (une nature pesante,
un lien qui relie deux modules, deux couches).
Le bilan annonce ce qui n’est pas dessiné :

```text
814 liens entre bâtiments non dessinés (plafond de 2 000). Lever le plafond : "maxLinks" dans .waferscape.json.
```

Un classement unique vidait d’abord la base de ses tuyaux : les liens `sql` et `fk` sont les plus
légers. D’où le partage par nature.

## Régler l’analyse : `.waferscape.json`

Un fichier facultatif à la racine du projet analysé :

```json
{
  "name": "Ma boutique",
  "exclude": ["generated/**", "*.pb.go"],
  "maxLinks": 4000,
  "gitignore": true,
  "includeLibraries": false,
  "rules": [
    { "path": "app/Api/**", "layer": "server", "kind": "routes", "module": "api" },
    { "path": "legacy/*.php", "module": "legacy" }
  ]
}
```

| Clé | Effet | Défaut |
|---|---|---|
| `name` | nom affiché | Premier `name` non vide dans `package.json`, puis `composer.json`, puis `pyproject.toml` (section `[project]` puis `[tool.poetry]`). À défaut, le nom du dossier. |
| `exclude` | chemins à ignorer | rien |
| `maxLinks` | plafond de liens dessinés | `2000` |
| `gitignore` | `false` : montrer aussi ce que le `.gitignore` écarte | `true` |
| `includeLibraries` | `true` pour montrer les bibliothèques recopiées reconnues | `false` |
| `rules` | couche, genre ou module imposés à des fichiers | aucune |

Un **motif de chemin** accepte `*` (tout sauf `/`), `**` (tout) et `?` (un caractère).
Il ne tient pas compte de la casse.
`\` vaut `/` (chemin copié sous Windows) ; en JSON, il s’écrit doublé (`app\\Api`).
Un motif sans `/` porte sur le nom du fichier ou du dossier (`*.pb.go`). Comme dans un `.gitignore` :

| Écriture | Sens |
|---|---|
| `**/fixtures/**` | `**/` vaut zéro dossier ou plus : `fixtures/` est pris aussi à la racine |
| `/generated`, `./generated` | à la racine du projet seulement |
| `generated/` | un dossier de ce nom, à tout niveau, avec son contenu ; jamais un fichier |
| `app/Api` | chemin écrit en toutes lettres : le fichier, ou le dossier avec son contenu |

Un motif qui ne désigne aucun chemin (`/`, `./`) est refusé.

Les **règles** s’appliquent dans l’ordre ; le premier réglage d’un champ l’emporte.
`layer` : `interface`, `front`, `server`, `data`, `database`.
`kind` : `entry`, `page`, `component`, `style`, `class`, `functions`, `routes`, `test`, `model`, `table`.
`module` : un nom de secteur.

Une clé inconnue ou une valeur hors vocabulaire est **refusée**, avec son nom : un réglage qui ne fait
rien est pire que pas de réglage.
Au lancement, le message s’affiche dans le terminal et Waferscape s’arrête (code de sortie 2).
Pendant que le serveur tourne, l’écran de chargement le montre : « Le projet n’a pas pu être analysé : … ».

```text
« D:/projets/absent » n'est pas un dossier.
.waferscape.json n'est pas du JSON valide (ligne 1, colonne 10) : le texte s'arrête avant la fin
.waferscape.json doit contenir un objet { … }.
.waferscape.json : clé « exclure » inconnue. Reconnues : name, exclude, maxLinks, gitignore, includeLibraries, rules.
.waferscape.json : « maxLinks » doit être un nombre entier positif.
.waferscape.json : règle 1 de « rules », couche « serveur » inconnue. Couches : interface, front, server, data, database.
```

### Exemple : regrouper des secteurs trop fins

« Le premier dossier qui nomme » fait encore un secteur par gabarit sur certains projets.
Les dossiers de langues, eux, sont regroupés d’office depuis le 16/12/2026 : sur kanboard, projet
public, ses 40 fichiers de langues tenaient 39 secteurs d’un seul fichier ; leur regroupement a ramené le projet de
**156 à 118 secteurs** (68 → 29 d’un seul fichier).

Pour les gabarits, une règle suffit. Sur le même kanboard, elle ramène le projet à **39 secteurs** :

```json
{
  "rules": [
    { "path": "app/Template/**", "module": "templates" }
  ]
}
```

## Le cache

Ce que l’analyseur a relevé dans chaque fichier est gardé dans
`<projet>/.waferscape-cache/extraits.json` : compteurs, noms importés, classes, tables citées.
Jamais le code.

- Un fichier y est reconnu par sa taille et sa date de modification : une relance ne relit que ce qui a
  changé.
- Le cache n’est jamais une raison d’échouer : absent, illisible, périmé ou non inscriptible, on analyse
  sans lui. Si le dossier n’est pas inscriptible, le bilan le dit.
- Un changement dans le code qui relève les fichiers (`scan.js`, `texte.js`, `sql.js`, `orm.js`, `chemins-python.js`, `langages/`)
  le vide de lui-même.
- Les fichiers vides ou binaires restent hors du cache, donc relus à chaque analyse.

Le dossier porte son propre `.gitignore` (`*`), posé à sa création comme le fait `.pytest_cache` : git ne
le voit pas, sans rien ajouter au `.gitignore` du projet ; un `.gitignore` déjà présent dans le dossier
n’est pas réécrit. Avec `--no-cache`, le cache n’est ni lu ni écrit.

## Temps mesurés

Le 16/12/2026, Node 24, sur un poste de bureau récent.
« À froid » : premier passage, sans cache. « À chaud » : plus rien n’a changé.

| Projet | Fichiers | Tables | Liens (plafond d’alors : 2 000) | À froid | À chaud |
|---|---|---|---|---|---|
| waferscape (ce dépôt) | 26 | 0 | 43 | 51 ms | 4 ms |
| express | 154 | 0 | 65 | 89 ms | 10 ms |
| vuejs/core | 567 | 0 | 1 261 | 0,46 s | 25 ms |
| kanboard | 1 796 | 61 | 2 000 | 1,4 s | 76 ms |
| django | 2 782 | 22 | 2 000 | 2,1 s | 0,32 s |

Pour C#, le 24/12/2026, à froid : eShop (538 fichiers `.cs`) en 0,5 à 0,9 s, Newtonsoft.Json (948) en 2,6 à 3 s.
Avec ses 58 écrans Razor en plus, eShop passe de 997 à 1 101 liens, en 0,6 à 1,5 s selon la charge du poste.
Pour Dart, le même jour, à froid : flame 1.30.1 (537 fichiers, 1 374 liens) en 0,25 à 0,35 s, provider 6.1.2 (38) en 0,08 s.

Côté visionneuse, dans un vrai Chrome sans fenêtre, carte graphique réelle :
express et ses 154 bâtiments sont prêts en 3 à 4 secondes, kanboard et ses 1 857 en 43 secondes
(environ 7 secondes depuis que les gros projets sont regroupés).
Sans carte graphique (rendu logiciel), kanboard mettait 108 secondes avant ce regroupement.

## Limites connues

- **NestJS.** L’analyseur ne suit pas le préfixe global `app.setGlobalPrefix('api')`.
  Sans contrôleur reconnu, seuls les chemins commençant par `/` sont retenus dans les décorateurs.

- **Gabarits.** Seuls les noms écrits en clair dans les dossiers conventionnels sont résolus.
  Les noms calculés, les vues de paquets comme `notifications::email` et les dossiers configurés
  ailleurs ne sont pas suivis. Une inclusion conditionnelle indique une dépendance possible.

- **Par motifs, sans analyseur syntaxique.** Chaînes et commentaires sont masqués avant toute
  recherche. Une expression régulière JS exotique, un heredoc mal fermé ou une apostrophe typographique
  tombée hors d’une chaîne peuvent masquer la fin d’un bloc.
- **Des noms de dossiers en anglais.** `views`, `controllers`, `models`… Un projet qui range autrement
  tombe sur les devinettes du contenu : reprends la main avec `rules`.
- **Du code tiers hors des dossiers connus** (un dossier `libs/`, par exemple) est lu comme du code du
  projet : écarte-le avec `exclude`.
- **Des secteurs trop fins sur les gros projets** (voir l’exemple plus haut) : les dossiers de langues
  sont regroupés d’office, le reste (les gabarits surtout) se regroupe avec `rules`.
- **Des routes JS/TS déclarées autrement** : un préfixe testé à la main (`p.startsWith('/api/')`), un `switch` sur
  l’adresse, une adresse bâtie avec une variable.
- **Une fonction PHP déclarée dans plusieurs fichiers** : les appels mènent au premier trouvé, par ordre
  de chemin.
- **Razor, ce qui n’est pas suivi** : `asp-page`, `asp-controller` et `asp-action`, la navigation d’une page à
  l’autre, les composants de vue (`Component.InvokeAsync`, `<vc:…>`), les tag helpers du projet, le contrôleur qui
  rend une vue, le JavaScript des balises `<script>`.
- **C#, ce qui n’est pas suivi** : méthodes d’extension, type deviné derrière un `var`, membres venus d’un
  `using static`, réflexion, espaces de noms ajoutés par le SDK (`ImplicitUsings`), schéma d’Entity Framework, préfixe
  d’un groupe de routes, fichiers `.xaml`, références posées dans l’éditeur d’Unity (scènes, prefabs).
  Un type imbriqué mène au fichier du type qui le contient. Toutes les branches d’un `#if` sont lues, même
  celles qu’aucune compilation ne garde : un lien peut ne valoir que pour une cible.
- **Dart, ce qui n’est pas suivi** : les routes de navigation, les adresses demandées par un client HTTP, les
  tables déclarées en Dart (Drift, Floor), le code écrit par un générateur.
- **Shell, ce qui n’est pas suivi** : un chemin absolu ou bâti avec une autre variable, `bash -c "…"`, le texte
  envoyé par `ssh`, `python -m module`, une commande passée en argument à une fonction du projet, les scripts
  sans extension. Le SQL n’est lu que dans une variable, ou donné à `mysql`, `mariadb`, `psql`, `sqlite3`, `sqlcmd`.
- **PowerShell, ce qui n’est pas suivi** : un paramètre, même avec une valeur par défaut, une variable de boucle ou
  d’environnement, `-Command "…"`, `Invoke-Expression`, une boucle qui inclut tout un dossier (`Get-ChildItem *.ps1`),
  un module cité par son seul nom, les manifestes `.psd1`.
- **Batch, ce qui n’est pas suivi** : un argument (`%1`), une variable de boucle qui prend plusieurs valeurs, une
  variable d’environnement ou saisie (`set /p`), `powershell -Command "…"`, un script lancé par son seul nom sans
  `call` ni extension. `goto` ne change pas l’ordre de lecture : les `cd` sont suivis du haut en bas du fichier.
- **Les tables, par leur nom.** Vues, procédures stockées et déclencheurs ne sont pas suivis. Une
  requête écrite en clair dans une chaîne du programme n’est une table que si deux fichiers la nomment.
- **Un gros projet n’a pas un bâtiment par fichier.** Au-delà de 400 éléments, les fichiers voisins
  partagent un bâtiment (300 au plus) et les plus petits modules partagent le secteur « autres modules »
  (30 secteurs au plus). La recherche et la fiche du bâtiment mènent à chaque fichier.
- **Un projet moyen très découpé n’a pas un secteur par petit dossier.** Jusqu’à 400 éléments, chaque fichier
  garde son bâtiment ; au-delà de 16 modules, les plus petits (5 éléments au plus) partagent le secteur
  « autres modules ». La fiche de chaque fichier donne son module d’origine, et la recherche le montre.

## Se servir de l’analyseur dans un programme

```js
import { analyser } from './analyzer/analyze.js';

const modele = analyser('D:/projets/mon-projet');        // { cache: false } pour ignorer le cache, { cache: 'dossier' } pour le ranger hors du projet
```

Un serveur peut héberger la visionneuse sous un sous-chemin : ses adresses (`./viewer/`, `./three/`, `./api/model`)
sont relatives à la page, et les paramètres de la page sont transmis à `./api/model`.

Le modèle ne contient pas le champ `racine` : `bin/waferscape.js` l’ajoute à sa réponse (dossier absolu du projet)
pour le bouton « Ouvrir dans VS Code ». Un hôte qui ne le transmet pas garde « Copier le chemin » seul.

`analyser` lève `ErreurDossier` (dossier absent) ou `ErreurConfig` (`.waferscape.json` fautif), toutes
deux avec un message dans la langue du système (français ou anglais). Leur champ `messages` porte les deux
versions, `en` et `fr`.
Elle rend le modèle au format `waferscape/0`, celui que la visionneuse consomme :

| Champ | Contenu |
|---|---|
| `format` | `waferscape/0` |
| `project` | `name`, `root`, `key` (chemin absolu normalisé, qui identifie le projet auprès des autres Waferscape) |
| `layers` | les couches présentes, de `interface` à `database` |
| `modules` | les secteurs, du plus fourni au moins fourni |
| `elements` | un bâtiment par fichier et par table : `id`, `name`, `path`, `layer`, `module`, `kind`, `lines`, `complexity`, `features`, `modified` (facultatif, vrai pour un fichier changé depuis le dernier commit), `commits` (facultatif, nombre de commits des 12 derniers mois qui ont modifié le fichier), `routes` (facultatif : les adresses que sert un fichier du serveur ou une page, préfixes reconnus compris, 500 au plus ; les adresses calculées ou trop longues sont écartées, `features.routes` peut donc en compter plus ; en C#, seules les adresses de `MapGet` et semblables, pas celles des attributs `[HttpGet]` ; en Razor, `@page` et `[Route]` suivis d’une adresse qui commence par `/`) |
| `links` | un lien par paire : `from`, `to`, `kind`, `refs` (références relevées dans le code pour la paire, dans les deux sens — une fonction appelée, une table citée, chaque nom qu’un import fait entrer : elles règlent la cadence des impulsions). Facultatifs, pour les imports et les inclusions : `deferred`, vrai quand aucun import de `from` vers `to` n’est exécuté au chargement (`import()`, `require` dans une fonction, `import type`, `import { type A }` sauf si le `tsconfig.json` le plus proche active `verbatimModuleSyntax`, qui charge alors le fichier ; une option héritée d’un paquet npm n’est pas vue ; import Python dans une fonction ou sous `TYPE_CHECKING` ; en C# et Razor, type employé sans en hériter ; les autres langages ne sont pas distingués) ; `back`, présent quand `to` dépend aussi de `from`, `load` au chargement ou `deferred` ; `backKind`, la nature de ce retour quand ce n’est pas `kind` (`a` inclut `b`, qui importe une classe de `a`) |
| `analysis` | `files`, `tables`, `links`, `limits` (facultatif : ce que la ville ne montre pas), `mostlyUnread` (facultatif, vrai quand le code d’un langage non lu dépasse le code lu : `limits` commence alors par lui), `empty` (facultatif : pourquoi la ville est vide), `cache` (`reused`, `read`), `fingerprint` (facultatif : empreinte du projet, voir plus bas), `ms` |

Le pipeline tient dans `analyzer/` :

| Fichier | Rôle |
|---|---|
| `scan.js` | parcourt le dossier, masque chaînes et commentaires, relève par motifs |
| `texte.js` | outils de lecture partagés : masque, accolades, comptages |
| `langages/` | un module par langage ajouté (`csharp.js`, `dart.js`, `shell.js`, `powershell.js`, `batch.js`) ; `commandes.js` porte ce que les scripts ont en commun ; `razor.js` prépare les écrans que `csharp.js` lit ; `index.js` dit comment en écrire un |
| `git.js` | ce que le `.gitignore` du projet laisse voir, et les fichiers changés depuis le dernier commit |
| `sql.js` | tables créées, citées, clés étrangères |
| `chemins-python.js` | les fichiers qu’un script Python désigne par leur chemin |
| `attributs-php.js` | attributs PHP 8 des routes Symfony et des entités Doctrine |
| `orm.js` | déclarations de tables et relations Laravel, Doctrine, Django et Prisma |
| `config.js` | lit et contrôle `.waferscape.json` |
| `classer.js` | couche, genre et module de chaque fichier |
| `model.js` | le modèle complet, tables comprises |
| `paquets.js` | imports d’un paquet du dépôt à l’autre et imports `#…`, d’après les `package.json` |
| `liens.js` | tous les liens entre éléments, sans plafond |
| `analyze.js` | enchaîne le tout et tient le cache |

Le plafond de liens dessinés (`maxLinks`) s’applique après le regroupement, dans `viewer/plafond.js`.

`bin/waferscape.js` appelle `analyser` et sert le modèle sur `/api/model`. La première page reçoit le modèle construit au lancement, chaque rechargement relance l’analyse.

`empreinte(dossier)` (`analyze.js`) rend l’empreinte actuelle du projet sans lire le code : chemins, tailles et dates des fichiers retenus
et des réglages, état git, nombre de sous-dossiers inaccessibles et nombre de fichiers par langage non lu.
Pour ces langages, modifier le contenu ou renommer un fichier sans changer les effectifs par langage laisse l’empreinte intacte.
L’analyse se poursuit sur les dossiers accessibles
et indique le nombre de refus dans `analysis.limits`. Les exclusions volontaires ne comptent pas comme des refus.
Si la racine est illisible, l’analyse s’arrête avec une erreur et `/api/empreinte` renvoie `{ "fingerprint": null }`.
Sinon, la page compare l’empreinte servie par cette adresse à `analysis.fingerprint` quand on y revient.
Un modèle sans `fingerprint` ne déclenche aucun contrôle.
