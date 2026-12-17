// La première règle satisfaite détermine la pièce. Même ordre côté serveur et dans la scène.
// `class_plain` et `functions_script` attendent leur modèle (demandé à la file 3D le 17/12/2026) : la
// règle peut vivre avant la pièce. Tant que son GLB n'existe pas, le serveur ne le propose pas et le
// bâtiment prend la pièce de son genre, puis la géométrie procédurale (kit.js, buildElement).
const rules = {
  class: [['api', 'externalCalls', 1, 'appels externes'], ['sql', 'sql', 2, 'requêtes SQL'], ['complex', 'methods', 12, 'méthodes'], ['plain', 'methods', 0, 'méthodes']],
  component: [['fetch', 'fetch', 3, 'appels réseau'], ['events', 'events', 5, 'événements'], ['dom', 'dom', 3, 'opérations DOM']],
  table: [['relations', 'foreignKeys', 2, 'clés étrangères'], ['volume', 'rows', 100000, 'lignes de données']],
  routes: [['hub', 'routes', 10, 'routes'], ['edge', 'routes', 1, 'routes']],
  model: [['dense', 'sql', 12, 'requêtes SQL'], ['light', 'sql', 1, 'requêtes SQL']],
  page: [['dom', 'dom', 10, 'opérations DOM'], ['light', 'dom', 0, 'opérations DOM']],
  functions: [['many', 'functions', 10, 'fonctions'], ['light', 'functions', 1, 'fonctions'], ['script', 'functions', 0, 'fonctions']],
  test: [['many', 'tests', 20, 'tests'], ['light', 'tests', 1, 'tests']],
  style: [['dense', 'lines', 350, 'lignes de style'], ['light', 'lines', 1, 'lignes de style']],
};

export function profile(e) {
  const base = e.kind === 'table' && !(e.features?.columns >= 18) ? null : e.kind;
  for (const [suffix, field, min, label] of rules[e.kind] || []) {
    const value = field === 'lines' ? e.lines : e.features?.[field];
    if (Number.isFinite(value) && value >= min) {
      return { key: e.kind + '_' + suffix, base, detail: label + ' · ' + value.toLocaleString('fr-FR') };
    }
  }
  return { key: null, base, detail: e.kind === 'table' && base ? 'Table large' : '' };
}

export const variants = Object.entries(rules).flatMap(([kind, list]) => list.map(([suffix]) => kind + '_' + suffix));
