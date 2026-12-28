import { langue, texte } from './langue.js';
import { NOMS_TRAIT } from './fiche.js';

// La première règle satisfaite détermine la pièce. Même ordre côté serveur et dans la scène.
// Une règle peut vivre avant sa pièce : tant que le GLB n'existe pas (les pièces ne sont pas dans Git),
// le serveur ne le propose pas et le bâtiment prend la pièce de son genre, puis la géométrie
// procédurale (kit.js, buildElement).
const rules = {
  class: [['api', 'externalCalls', 1], ['sql', 'sql', 2], ['complex', 'methods', 12], ['plain', 'methods', 0]],
  component: [['fetch', 'fetch', 3], ['events', 'events', 5], ['dom', 'dom', 3]],
  table: [['relations', 'foreignKeys', 2], ['volume', 'rows', 100000]],
  routes: [['hub', 'routes', 10], ['edge', 'routes', 1]],
  model: [['dense', 'sql', 12], ['light', 'sql', 1]],
  page: [['dom', 'dom', 10], ['light', 'dom', 0]],
  functions: [['many', 'functions', 10], ['light', 'functions', 1], ['script', 'functions', 0]],
  test: [['many', 'tests', 20], ['light', 'tests', 1]],
  style: [['dense', 'lines', 350], ['light', 'lines', 1]],
};

export function profile(e) {
  const base = e.kind === 'table' && !(e.features?.columns >= 18) ? null : e.kind;
  for (const [suffix, field, min] of rules[e.kind] || []) {
    const value = field === 'lines' ? e.lines : e.features?.[field];
    if (Number.isFinite(value) && value >= min) {
      const label = field === 'lines' ? texte('lines of CSS', 'lignes de style') : NOMS_TRAIT[field][1];
      return { key: e.kind + '_' + suffix, base, detail: label + ' · ' + value.toLocaleString(langue) };
    }
  }
  return { key: null, base, detail: e.kind === 'table' && base ? texte('Wide table', 'Table large') : '' };
}

// Les secondes pièces (<profil>_b) varient les profils fréquents. Pour la mémoire, les connecteurs
// et les tubes, les profils sous le seuil des repères de silhouettes.js permettent de les voir en démo.
const doubles = new Set([
  'functions_light', 'functions_script', 'functions_many', 'page_light', 'page_dom', 'class_plain',
  'component_dom', 'routes_edge', 'test_light',
]);
export const seconde = (key) => (doubles.has(key) ? key + '_b' : null);

// Noms de toutes les pièces que le serveur accepte de livrer, secondes comprises.
export const variants = Object.entries(rules).flatMap(([kind, list]) => list.map(([suffix]) => kind + '_' + suffix))
  .flatMap((key) => (doubles.has(key) ? [key, seconde(key)] : [key]));
