// Waferscape — la place de chaque fichier dans la ville.
//
// Deux devinettes, dans cet ordre : le dossier, puis le contenu. Le dossier d'un fichier annonce son
// rôle (tests/, views/, routes/…) ; à défaut, ce qu'il importe et ce qu'il fait disent s'il vit côté
// navigateur ou côté serveur. Aucun genre ne crée rien : chacun lit les nombres relevés par scan.js.
// Là où la devinette se trompe, une règle de .waferscape.json reprend la main.

import { LANGAGES } from './langages/index.js';

export const MODULE_RACINE = 'racine';

// Un nom de dossier au singulier (« controller », « template ») range comme son pluriel.
const canon = (d) => d.replace(/ies$/, 'y').replace(/s$/, '');
const ensemble = (noms) => new Set(noms.split(' ').map(canon));
const dans = (ensembleDesNoms, dossier) => ensembleDesNoms.has(canon(dossier));

// Dossiers qui rangent sans nommer : jamais un module.
const CONTENANTS = ensemble('src source app lib library core common shared general includes inc config settings conf tests test specs spec __tests__ __mocks__ testdata fixtures docs doc documentation examples example demo samples bin sbin scripts script tools build dist out output release target packages pkg modules plugins extensions addons themes packages-private');
// Dossiers qui rangent par type : un module au premier niveau, un simple rangement en dessous.
const PAR_TYPE = ensemble('components pages views templates layouts partials controllers models entities services repositories handlers routes router api middleware utils helpers migrations seeds http console providers exceptions events listeners jobs commands mail emails notifications policies observers requests forms types typings interfaces constants lang locales i18n server client frontend backend ui renderer assets static public www css styles js ts actions filters validators helpers formatters decorators subscribers plugins db database sql');
// Dossiers de langues : ils rangent aussi par type, mais leurs sous-dossiers (une langue chacun) ne
// sont pas des modules. Sauté comme les autres, un dossier de langues faisait un secteur par langue
// (mesuré le 16/12/2026 sur kanboard : 156 secteurs, dont 68 d'un seul fichier) : il est donc le module.
// Les autres dossiers par type (gabarits surtout) se règlent par une règle « module » de .waferscape.json.
const LANGUES = ensemble('lang locales i18n');
const DOSSIERS_TESTS = ensemble('tests test __tests__ spec specs e2e phpunit testing cypress playwright unit integration functional');

// Rôle du dossier le plus profond qui en porte un.
const ROLES = new Map();
for (const [role, noms] of [
  ['server', 'server backend services controllers routes router middleware cron jobs workers tasks cli cmd api graphql sockets bin scripts tools'],
  ['front', 'client frontend front components pages views ui widgets renderer browser www public assets static layouts templates partials themes'],
  ['data', 'models model entities entity db database repositories repository dao schema schemas migrations prisma drizzle'],
]) for (const n of noms.split(' ')) ROLES.set(canon(n), role);

// Bibliothèques qui tranchent entre navigateur et serveur quand le dossier ne dit rien. Une portée
// seule (« @angular ») vaut pour tous ses paquets ; un paquet nommé en entier (« @apollo/client »)
// l'emporte sur sa portée.
const BIBLI_FRONT = new Set('react react-dom react-router react-router-dom react-router-native @remix-run vue vue-router vuex pinia svelte @sveltejs solid-js angular @angular jquery lit alpinejs preact astro gatsby next nuxt @tanstack zustand redux @reduxjs mobx d3 three chart.js htmx.org stimulus bootstrap tailwindcss @ionic @mui @chakra-ui antd vant element-ui framer-motion react-hook-form @hookform wouter svelte-routing marked highlight.js prismjs mermaid katex leaflet mapbox mapbox-gl @mapbox pixi.js @babylonjs @apollo/client'.split(' '));
const BIBLI_SERVEUR = new Set('express koa @koa fastify @fastify hapi @hapi @nestjs socket.io ws graphql graphql-yoga apollo-server @apollo passport passport-local jsonwebtoken bcrypt bcryptjs dotenv cors helmet morgan multer winston pino bull bullmq agenda nodemailer @nodemailer aws-sdk @aws-sdk grpc @grpc amqplib kafkajs hono elysia restify polka @h3 h3 undici node-fetch node-cache express-session connect compression body-parser cookie-parser serve-static swagger-ui-express swagger-jsdoc zod ajv class-validator type-graphql objection bookshelf cycle @mikro-orm couchbase nats ioredis @remix-run/node @remix-run/express @remix-run/serve @remix-run/dev'.split(' '));
const ACCES_DONNEES_JS = /^(?:pg|mysql|mysql2|mongodb|redis|sqlite|sqlite3|better-sqlite3|mssql|tedious|oracledb|prisma|@prisma|drizzle-orm|mongoose|sequelize|typeorm|knex|@libsql|dexie|lowdb|@mysql|@planetscale|@neondatabase)$/;
export const CONFIG_JS = /(?:^|[./])config\.[cm]?[jt]s$|\.eslintrc\.[cm]?js$|\.prettierrc\.[cm]?js$|\.babelrc\.[cm]?js$/;
const PAGE_JS = /^(?:index|app|main|page|home|_app|_layout)$/;
// Modules fournis par Node : un fichier qui les importe tourne côté serveur.
const NOYAU_NODE = new Set('assert async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns domain events fs http http2 https inspector module net os path perf_hooks process punycode querystring readline repl stream string_decoder sys timers tls trace_events tty url util v8 vm wasi worker_threads zlib'.split(' '));
const ORM_PY = /^(?:sqlalchemy|django\.db|peewee|tortoise|pymongo|psycopg2?|pymysql|aiomysql|asyncpg|redis|pony|sqlmodel|databases|aiosqlite|clickhouse|influxdb)(?:\.|$)/i;
// Une classe mère qui est un modèle (Eloquent, ModelBase, une entité…) : seul son dernier nom compte.
const ORM_PHP = /^(?:\\?[\p{L}_][\p{L}\p{N}_\\]*)?\\?(?:model|modelbase|modele|modelebase|eloquent|activerecord|entity|orm|record|migration)$/iu;

// Côté d'une bibliothèque importée ou déclarée : « front », « server », ou rien si elle est inconnue.
export function coteBibliotheque(spec) {
  const parts = spec.split('/');
  for (const nom of spec.startsWith('@') ? [parts.slice(0, 2).join('/'), parts[0]] : [parts[0]]) {
    if (BIBLI_FRONT.has(nom)) return 'front';
    if (BIBLI_SERVEUR.has(nom)) return 'server';
  }
  return '';
}

// Nom du fichier sans dossier, nom sans extension, extension : tout en minuscules.
function decouper(chemin) {
  const segs = chemin.split('/'), nom = segs[segs.length - 1], point = nom.lastIndexOf('.');
  return { nom, base: point > 0 ? nom.slice(0, point) : nom, ext: point > 0 ? nom.slice(point + 1) : '', dossiers: segs.slice(0, -1).map((d) => d.toLowerCase()) };
}

// Dossier de tests parmi les deux derniers, nom de test, ou assez de cas de test dans le fichier.
function estTest({ nom, dossiers }, langue, e) {
  return dossiers.slice(-2).some((d) => dans(DOSSIERS_TESTS, d))
    || /\.(?:test|spec)\.[a-z]+$/.test(nom) || /Test\.php$/.test(nom) || /^test_\w+\.py$/.test(nom) || /^[A-Z]\w*Test\.py$/.test(nom) || /^tests?_\w+\.(?:php|js|ts)$/.test(nom)
    || (langue === 'py' ? e.tests >= 1 : e.tests >= 2);
}

function roleLePlusProfond(dossiers) {
  for (let i = dossiers.length - 1; i >= 0; i--) { const r = ROLES.get(canon(dossiers[i])); if (r) return r; }
  return '';
}

// Navigateur ou serveur : le dossier d'abord, puis l'extension, puis les bibliothèques importées.
// Sans aucun indice, le penchant du projet (prior) l'emporte et le fichier est marqué indécis :
// il suivra ensuite la majorité de son module.
function coteJs(e, dossiers, nom, prior) {
  const role = roleLePlusProfond(dossiers);
  // Un dossier serveur (api, services) abrite parfois un client du navigateur : le DOM ou les événements en témoignent.
  if (role === 'server' && (e.dom || e.evenements)) return { cote: 'front', hesite: false };
  if (role) return { cote: role === 'data' ? 'server' : role, hesite: false };
  if (/\.[jt]sx$|\.vue$|\.svelte$/.test(nom) || e.composant) return { cote: 'front', hesite: false };
  let front = 0, serveur = 0;
  for (const s of e.imports || []) {
    const biblio = coteBibliotheque(s);
    if (biblio === 'front') front += 2;
    else if (biblio === 'server' || s.startsWith('node:') || NOYAU_NODE.has(s.split('/')[0])) serveur += 2;
  }
  if (e.dom || e.evenements || e.fetch) front += 1;
  if (e.routes || e.sql) serveur += 1;
  return serveur === front ? { cote: prior, hesite: true } : { cote: serveur > front ? 'server' : 'front', hesite: false };
}

// Une petite classe (de données, d'erreur) ne fait pas d'un fichier de fonctions une « Classe » : chaque
// classe et chaque méthode pèse autant qu'une fonction. Ne comparer qu'aux méthodes ferait basculer cinq
// classes de données suivies d'un main() (vu sur la bibliothèque standard de Python, le 24/12/2026).
// Même règle en JavaScript et en PHP depuis le 25/12/2026 : une classe, une méthode et 87 fonctions
// donnaient une « Classe » dans un projet réel.
const classeOuFonctions = (e) => (e.classes && (e.fonctions || 0) <= e.classes + (e.methodes || 0) ? 'class' : 'functions');

// Un JavaScript côté navigateur : composant, page ou fonctions ; côté serveur : route, modèle de
// données, classe ou fonctions. Les genres ne se ressemblent pas d'un côté à l'autre.
function classerJs(e, nom, base, ext, dossiers, test, prior) {
  if (!test && e.routeFichier) return { layer: 'server', kind: 'routes' };
  // Dans SvelteKit, le dossier « routes » contient aussi les écrans qui appellent les +server.
  if (!test && nom === '+page.svelte' && dossiers.some((d, i) => d === 'routes' && dossiers[i - 1] === 'src')) return { layer: 'front', kind: 'component' };
  const { cote, hesite } = coteJs(e, dossiers, nom, prior), dernier = dossiers[dossiers.length - 1] || '', data = roleLePlusProfond(dossiers) === 'data';
  const g = {};
  if (test) { g.layer = cote; g.kind = 'test'; }
  else if (cote === 'server' && CONFIG_JS.test(nom)) { g.layer = 'server'; g.kind = 'functions'; }
  else if (cote === 'front' && (ext === 'vue' || ext === 'svelte' || e.composant)) { g.layer = 'front'; g.kind = 'component'; }
  else if (cote === 'front' && (canon(dernier) === 'page' || canon(dernier) === 'view' || PAGE_JS.test(base))) { g.layer = 'front'; g.kind = 'page'; }
  else if (cote === 'server' && e.routes && (['route', 'router', 'api', 'controller'].includes(canon(dernier)) || e.routes >= 3)) { g.layer = 'server'; g.kind = 'routes'; }
  else if (cote === 'server' && (data || e.sql >= 2 || (e.imports || []).some((s) => ACCES_DONNEES_JS.test(s.split('/')[0])))) { g.layer = 'data'; g.kind = 'model'; }
  else if (cote === 'server') { g.layer = 'server'; g.kind = classeOuFonctions(e); }
  else { g.layer = cote; g.kind = 'functions'; }
  if (hesite) g.hesite = true;
  return g;
}

function classerPy(e, base, dossiers, test) {
  if (test) return { layer: 'server', kind: 'test' };
  if (roleLePlusProfond(dossiers) === 'data' || /^(?:models?|entities|schema|database|db)$/.test(base) || (e.imports || []).some((s) => ORM_PY.test(s.split(':')[0])) || e.sql >= 2) return { layer: 'data', kind: 'model' };
  if (e.routes || /^(?:urls|routes|controllers?|views?|api)$/.test(base) || ['route', 'router', 'api', 'controller', 'view'].includes(canon(dossiers[dossiers.length - 1] || ''))) return { layer: 'server', kind: 'routes' };
  return { layer: 'server', kind: classeOuFonctions(e) };
}

function classerPhp(e, base, dossiers, test) {
  if (test) return { layer: 'server', kind: 'test' };
  // Une vue : du HTML hors des balises PHP, et peu de code à côté.
  const role = roleLePlusProfond(dossiers), dernier = dossiers[dossiers.length - 1] || '';
  if (e.hors > 0 && ((e.balises >= 3 && e.hors >= 0.2 * (e.hors + e.dans)) || (role === 'front' && e.balises >= 1))) return { layer: 'interface', kind: 'page' };
  if (['route', 'router'].includes(canon(dernier)) || (e.routes >= 2 && !e.classes)) return { layer: 'server', kind: 'routes' };
  // Un modèle : par sa classe mère ou son propre nom (Model, ModeleBase, Entity…), derrière un alias d'importation au besoin.
  const modele = (n) => ORM_PHP.test(n) || ORM_PHP.test(e.alias?.[n.toLowerCase().replace(/\\+$/, '')] || '');
  const donnees = role === 'data' || /^(?:models?|entities|schemas?)$/.test(base) || (e.utilise || []).some(modele) || (e.types || []).some(modele) || (e.sql >= 2 && !e.routes);
  if (donnees) return { layer: 'data', kind: 'model' };
  return { layer: 'server', kind: classeOuFonctions(e) };
}

// Couche et genre d'un fichier. Chemin relatif avec des « / », langue et relevé de scan.js ;
// prior : penchant du projet (« front » ou « server ») pour un JavaScript sans indice.
export function classer(chemin, langue, e, prior = 'front') {
  const { nom, base, ext, dossiers } = decouper(chemin);
  if (langue === 'html') return { layer: 'interface', kind: 'page' };
  if (langue === 'css') return { layer: 'front', kind: 'style' };
  if (langue === 'sql') return { layer: 'database', kind: 'model' };
  if (LANGAGES.has(langue)) return LANGAGES.get(langue).classer({ nom, base, dossiers }, e);
  const test = estTest({ nom, dossiers }, langue, e);
  if (langue === 'prisma') return test ? { layer: 'server', kind: 'test' } : { layer: 'database', kind: 'model' };
  if (langue === 'py') return classerPy(e, base, dossiers, test);
  if (langue === 'php') return classerPhp(e, base, dossiers, test);
  return classerJs(e, nom, base, ext, dossiers, test, prior);
}

// Le premier dossier qui nomme quelque chose : ni un conteneur générique, ni un dossier de tests,
// ni — à partir du second niveau — un dossier qui range par type. Un dossier de langues, lui, nomme.
// Un langage de langages/ ajoute ses propres conteneurs (« Assets » d'un projet Unity), pour ses fichiers seulement.
export function moduleDe(chemin, langue = '') {
  const segs = chemin.split('/'), propres = LANGAGES.get(langue)?.contenants || [];
  for (let i = 0; i < segs.length - 1; i++) {
    const d = segs[i].toLowerCase();
    if (dans(LANGUES, d)) return segs[i];
    if (propres.includes(d) || dans(CONTENANTS, d) || dans(DOSSIERS_TESTS, d) || (i > 0 && dans(PAR_TYPE, d))) continue;
    return segs[i];
  }
  return MODULE_RACINE;
}

// Un projet rangé par type (src/server, lib/screens, tests…) n'a presque aucun dossier parlant : « racine »
// y avalait la ville (mesuré le 25/12/2026 : 83 % de Nexa, 78 % d'une application Flutter). Au-delà de
// PART_RACINE des fichiers, chacun prend le nom d'un dossier que moduleDe a sauté. Le seuil laisse tels
// quels les projets découpés par métier, où « racine » n'est que le code partagé (39 % d'un projet
// Next.js, 14 % d'un gros projet Unity).
const PART_RACINE = 0.4;
// En dessous, un nom ne vaut pas un secteur : ses fichiers restent dans « racine ».
const FICHIERS_MIN = 3;
// Conteneurs qui ne disent rien, même faute de mieux.
const NEUTRES = ensemble('src source app lib includes inc packages packages-private pkg modules dist build out output release target');

// Le premier dossier qui range par type, sinon le dossier de tests, sinon le dernier conteneur qui dit
// quelque chose (scripts, common, docs). Vide pour un fichier posé à la racine ou sous src/.
export function moduleDeRepli(chemin, langue = '') {
  const l = LANGAGES.get(langue), dossiers = chemin.split('/').slice(0, -1);
  const nommes = dossiers.filter((d) => !l?.contenants?.includes(d.toLowerCase()) || l.parType?.includes(d.toLowerCase()));
  const type = nommes.find((d) => dans(PAR_TYPE, d.toLowerCase()) || l?.parType?.includes(d.toLowerCase()));
  return type || nommes.find((d) => dans(DOSSIERS_TESTS, d.toLowerCase())) || nommes.findLast((d) => !dans(NEUTRES, d.toLowerCase())) || '';
}

// recs : { chemin, langue, module, moduleImpose }. Répartit « racine » sur place quand il pèse trop ; un
// module imposé par .waferscape.json ne bouge pas.
export function repartirRacine(recs) {
  const enRacine = recs.filter((r) => r.module === MODULE_RACINE && !r.moduleImpose);
  if (enRacine.length <= recs.length * PART_RACINE) return;
  const parNom = new Map(), connus = new Set(recs.map((r) => r.module.toLowerCase()));
  for (const r of enRacine) {
    const nom = moduleDeRepli(r.chemin, r.langue), cle = nom.toLowerCase();
    if (nom) { if (!parNom.has(cle)) parNom.set(cle, []); parNom.get(cle).push([r, nom]); }
  }
  for (const [cle, groupe] of parNom) if (groupe.length >= FICHIERS_MIN || connus.has(cle)) for (const [r, nom] of groupe) r.module = nom;
}
