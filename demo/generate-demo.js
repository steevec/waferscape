// Projet web fictif pour la démo et les captures : une boutique en ligne découpée en modules.
// Aucune donnée réelle : tout est tiré d'un générateur pseudo-aléatoire à graine fixe, donc
// la même graine redonne toujours la même ville.
//
// Format du modèle (v0) — c'est aussi ce que produira l'analyseur :
//   { project, layers: [...], modules: [...], elements: [Element], links: [{ from, to, kind, refs }] }
//   refs : références relevées dans le code pour ce lien (facultatif, 1 par défaut)
//   Element = { id, name, path, layer, module, kind, lines, complexity (0..1), features: {...}, routes? }
//   routes : adresses servies par le fichier (facultatif), pour la recherche et la fiche
//   layer : interface | front | server | data | database
//   kind  : entry | page | component | style | class | functions | routes | test | model | table
//   Un élément incomplet s'affiche quand même : lines, complexity, features, module et nom absents
//   reçoivent un défaut (viewer/layout.js, completer). Une couche absente de layers a son anneau après
//   les autres, et une seconde interface a le sien autour du cœur.

export const LAYERS = ['interface', 'front', 'server', 'data', 'database'];

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const MODULES = [
  { name: 'catalog', weight: 2.2, tables: ['products', 'brands', 'categories', 'tags', 'images', 'variants', 'reviews', 'collections', 'prices', 'suppliers'] },
  { name: 'cart', weight: 1.4, tables: ['items', 'coupons', 'totals', 'rules', 'notes', 'sessions'] },
  { name: 'checkout', weight: 1.8, tables: ['orders', 'addresses', 'shipments', 'carriers', 'steps', 'taxes', 'quotes', 'returns'] },
  { name: 'account', weight: 1.5, tables: ['users', 'profiles', 'addresses', 'logins', 'preferences', 'favorites', 'notifications'] },
  { name: 'admin', weight: 2.4, tables: ['users', 'roles', 'permissions', 'audits', 'settings', 'tasks', 'alerts', 'sessions', 'menus', 'reports', 'invites'] },
  { name: 'blog', weight: 1.1, tables: ['posts', 'comments', 'authors', 'tags', 'categories'] },
  { name: 'payment', weight: 1.2, tables: ['methods', 'transactions', 'gateways', 'invoices', 'refunds'] },
  { name: 'search', weight: 1.0, tables: ['queries', 'results', 'filters', 'suggestions'] },
];

// Adresses d'un fichier de routes, autant que sa fiche en compte (21 au plus). Sans tirage : la ville d'une graine reste la même.
const SUITES = ['', '/{id}', '/search', '/export', '/{id}/edit', '/{id}/history', '/stats', '/import', '/{id}/duplicate', '/{id}/archive', '/recent', '/{id}/comments', '/tags', '/{id}/files', '/settings', '/{id}/status', '/batch', '/{id}/share', '/drafts', '/{id}/notes', '/preview'];
const adresses = (module, n) => SUITES.slice(0, n).map((s) => `/api/${module}${s}`);
const majuscule = (s) => s[0].toUpperCase() + s.slice(1);

export function generateDemo({ seed = 7 } = {}) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const between = (a, b) => a + (b - a) * r();
  const skew = () => Math.pow(r(), 1.8); // beaucoup de fichiers simples, quelques monstres
  const elements = [];
  const links = [];
  const appelsTests = [];
  let n = 0;
  const add = (e) => { e.id = 'e' + (n++); elements.push(e); return e; };

  const entry = add({ name: 'index.html', path: 'public/index.html', layer: 'interface', module: '*', kind: 'entry', lines: 420, complexity: 0.75, features: { pages: 6, scripts: 14, styles: 5 } });

  for (const m of MODULES) {
    const w = m.weight;
    const front = [], server = [], data = [], tables = [];
    const nComp = Math.round(between(2, 5) * w);
    for (let i = 0; i < nComp; i++) {
      const c = skew();
      const kind = i === 0 ? 'page' : r() < 0.15 ? 'style' : 'component';
      const name = `${m.name}-${kind}-${i}.${kind === 'style' ? 'css' : 'js'}`;
      front.push(add({ name, path: `src/front/${m.name}/${name}`, layer: 'front', module: m.name, kind, lines: Math.round(40 + c * 900), complexity: c, features: { functions: Math.round(2 + c * 30), dom: Math.round(c * 25), fetch: Math.round(c * 6), events: Math.round(c * 18) } }));
    }
    const nSrv = Math.round(between(2, 6) * w);
    for (let i = 0; i < nSrv; i++) {
      const c = skew();
      const kind = i === 0 ? 'routes' : r() < 0.25 ? 'functions' : 'class';
      const name = `${m.name[0].toUpperCase() + m.name.slice(1)}${kind === 'class' ? 'Service' + i : kind === 'routes' ? 'Routes' : 'Helpers' + i}.php`;
      server.push(add({ name, path: `src/server/${m.name}/${name}`, layer: 'server', module: m.name, kind, lines: Math.round(60 + c * 1400), complexity: c, features: { methods: Math.round(1 + c * 28), functions: kind === 'functions' ? Math.round(3 + c * 20) : 0, routes: kind === 'routes' ? Math.round(3 + c * 18) : 0, sql: Math.round(c * 8 * r()), externalCalls: Math.round(c * 3 * r()) } }));
    }
    server[0].routes = adresses(m.name, server[0].features.routes);
    if (r() < 0.7) {
      const test = add({ name: `${m.name}.test.php`, path: `tests/${m.name}.test.php`, layer: 'server', module: m.name, kind: 'test', lines: Math.round(between(80, 500)), complexity: between(0.2, 0.8), features: { tests: Math.round(between(4, 40)) } });
      // Premier service du module ou, si le module n’a que des fonctions, son premier fichier d’aide.
      const cible = server.find((s) => s.kind === 'class') ?? server[1];
      appelsTests.push({ from: test.id, to: cible.id, kind: 'call', refs: 1 });
    }
    const nData = Math.max(1, Math.round(between(1, 3) * w));
    for (let i = 0; i < nData; i++) {
      const c = skew();
      data.push(add({ layer: 'data', module: m.name, kind: 'model', lines: Math.round(50 + c * 700), complexity: c, features: { methods: Math.round(2 + c * 20), sql: Math.round(2 + c * 25) } }));
    }
    const nTab = Math.max(1, Math.round(between(1.5, 4.5) * w));
    // Tirage sans remise sur une copie par génération. Un seul tirage par nom pour garder la même ville.
    const noms = [...m.tables];
    for (let i = 0; i < nTab; i++) {
      const cols = Math.round(between(3, 32));
      const [nom] = noms.splice(Math.floor(r() * noms.length), 1);
      r(); // Ancien tirage du nombre de clés étrangères, conservé pour ne pas décaler la suite.
      tables.push(add({ name: `${m.name}_${nom}`, path: `db/${m.name}`, layer: 'database', module: m.name, kind: 'table', lines: cols, complexity: cols / 32, features: { columns: cols, foreignKeys: 0, rows: Math.round(Math.pow(10, between(1, 6.5))) } }));
    }
    // Liens : interface -> pages, composants -> routes, routes -> services -> dépôts -> tables.
    links.push({ from: entry.id, to: front[0].id, kind: 'include' });
    for (const f of front.slice(1)) links.push({ from: front[0].id, to: f.id, kind: 'import' });
    for (const f of front) if (r() < 0.6) links.push({ from: f.id, to: server[0].id, kind: 'http' });
    for (const s of server.slice(1)) links.push({ from: server[0].id, to: s.id, kind: 'call' });
    for (const s of server) if (s.kind === 'class' || s.kind === 'routes') links.push({ from: s.id, to: pick(data).id, kind: 'call' });
    // Nommer après le tirage des liens, sans changer l'ordre ni le nombre des tirages.
    const roles = new Map();
    for (const d of data) {
      const cibles = tables.filter(() => r() < 0.55);
      for (const t of cibles) links.push({ from: d.id, to: t.id, kind: 'sql' });
      const nomsCibles = cibles.map((t) => t.name.split('_').map(majuscule).join(''));
      const role = nomsCibles.find((nom) => !roles.has(nom)) ?? nomsCibles[0] ?? majuscule(m.name) + 'NoTable';
      const rang = (roles.get(role) ?? 0) + 1;
      roles.set(role, rang);
      d.name = `${role}${rang > 1 ? rang : ''}Repository.php`;
      d.path = `src/data/${m.name}/${d.name}`;
    }
    for (let i = 1; i < tables.length; i++) if (r() < 0.5) {
      links.push({ from: tables[i].id, to: tables[Math.floor(r() * i)].id, kind: 'fk' });
      tables[i].features.foreignKeys++;
    }
  }
  // Quelques dépendances entre modules (le panier appelle le catalogue, etc.).
  const servers = elements.filter((e) => e.layer === 'server' && e.kind === 'class');
  for (let i = 0; i < 10; i++) { const a = pick(servers), b = pick(servers); if (a.module !== b.module) links.push({ from: a.id, to: b.id, kind: 'call' }); }
  // Un fichier de configuration sans fonction par module (gabarits, scripts : le rôle le plus fréquent
  // des vrais projets, mesuré le 17/12/2026 sur dix d'entre eux). Ajoutés en fin de liste pour que les
  // identifiants des autres éléments ne bougent pas, et tirés d'un troisième générateur pour la même
  // raison que les références.
  const rs = rng(seed + 2000);
  for (const m of MODULES) {
    const routes = elements.find((e) => e.layer === 'server' && e.module === m.name && e.kind === 'routes');
    const name = `${m.name[0].toUpperCase() + m.name.slice(1)}Config.php`;
    const s = add({ name, path: `src/server/${m.name}/${name}`, layer: 'server', module: m.name, kind: 'functions', lines: Math.round(30 + rs() * 150), complexity: rs() * 0.3, features: { functions: 0 } });
    links.push({ from: routes.id, to: s.id, kind: 'call' });
  }
  // Références relevées par lien (cadence des impulsions) : beaucoup de liens légers, quelques gros. Tirées
  // d'un second générateur pour que la ville elle-même (éléments, liens) reste celle d'avant.
  const rr = rng(seed + 1000);
  for (const l of links) l.refs = 1 + Math.floor(Math.pow(rr(), 2.5) * 40);
  // Ajouter les appels fictifs après les tirages pour préserver les références des autres liens.
  links.push(...appelsTests);

  return { format: 'waferscape/0', project: { name: 'Demo shop', root: 'demo' }, layers: LAYERS, modules: MODULES.map((m) => m.name), elements, links };
}
