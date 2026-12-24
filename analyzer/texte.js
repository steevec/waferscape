// Waferscape — les outils de lecture par motifs, communs à scan.js et aux modules de langages/.
//
// Tous travaillent sur un texte en mémoire, en un passage : leur coût est linéaire, y compris sur un
// fichier mal formé (voir l'en-tête de scan.js). Rien ici ne connaît un langage en particulier.

import { releverSql } from './sql.js';

export class Masque {
  constructor(texte) { this.t = texte; this.morceaux = []; this.debut = 0; }
  // Masque [de, a) : espaces, retours à la ligne conservés.
  blanc(de, a) {
    if (a <= de) return;
    if (de > this.debut) this.morceaux.push(this.t.slice(this.debut, de));
    let retours = 0;
    for (let k = de; k < a; k++) if (this.t.charCodeAt(k) === 10) retours++;
    this.morceaux.push(retours ? ' '.repeat(a - de - retours) + '\n'.repeat(retours) : ' '.repeat(a - de));
    this.debut = a;
  }
  // La queue non masquée est poussée même quand rien n'a été masqué (un fichier sans commentaire).
  texte() { if (this.debut < this.t.length) this.morceaux.push(this.t.slice(this.debut)); return this.morceaux.join(''); }
}

// `i` est sur le guillemet ouvrant : rend l'indice juste après le fermant (`arretLigne` : une
// chaîne non fermée s'arrête en fin de ligne, règle de JS et de Python).
export function finChaine(t, i, q, arretLigne) {
  i++;
  while (i < t.length) {
    const c = t[i];
    if (c === '\\') { i += 2; continue; }
    if (c === q) return i + 1;
    if (arretLigne && c === '\n') return i;
    i++;
  }
  return i;
}

// Profondeur d'accolade à chaque position du texte masqué (0 : haut du fichier ; n : dans n accolades).
export function profondeurs(m) {
  const p = new Int32Array(m.length);
  let d = 0;
  for (let i = 0; i < m.length; i++) { const c = m.charCodeAt(i); if (c === 123) p[i] = ++d; else if (c === 125) p[i] = d = d > 0 ? d - 1 : 0; else p[i] = d; }
  return p;
}

// Apparie en un passage les signes ouvrants (code `ouvre`) et fermants (code `ferme`) : à l'indice
// d'un ouvrant, l'indice de son fermant (-1 s'il n'est jamais fermé).
export function apparier(m, ouvre, ferme) {
  const paires = new Int32Array(m.length).fill(-1), pile = [];
  for (let i = 0; i < m.length; i++) {
    const c = m.charCodeAt(i);
    if (c === ouvre) pile.push(i);
    else if (c === ferme && pile.length) paires[pile.pop()] = i;
  }
  return paires;
}

// Rend la fonction « indice de l'accolade fermant celle qui est à `o` » (fin du texte si jamais fermée).
export function fermetures(m) {
  const paires = apparier(m, 123, 125);
  return (o) => (paires[o] < 0 ? m.length - 1 : paires[o]);
}

// Rend la fonction « indice de la parenthèse fermant celle qui est à `o` » (-1 si elle n'est pas
// fermée à moins de 4 000 caractères par défaut).
export function parentheses(m) {
  const paires = apparier(m, 40, 41);
  return (o, limite = 4000) => (paires[o] - o < limite ? paires[o] : -1);
}

// En-têtes de type (« class A extends B { ») : [index, texte jusqu'à l'accolade, nom, accolade].
// `tete` reconnaît jusqu'au nom ; l'accolade est la première qui suit, sans « ; » entre les deux. Le
// prochain « { » ou « ; » n'est cherché qu'une fois : un motif « [^{;]*\{ » relirait la suite du
// fichier depuis chaque en-tête sans accolade.
export function* entetes(m, tete) {
  const stops = /[{;]/g;
  let stop = -1, fin = 0;
  for (const r of m.matchAll(tete)) {
    const apres = r.index + r[0].length;
    if (r.index < fin) continue;
    if (stop < apres) { stops.lastIndex = apres; stop = stops.exec(m)?.index ?? m.length; }
    if (m[stop] !== '{') continue;
    fin = stop + 1;
    yield [r.index, m.slice(r.index, fin), r[1], stop];
  }
}

// Dit, pour des positions demandées en ordre croissant, si l'une tombe strictement dans une des
// plages [début, fin], elles-mêmes triées par début.
export function dansPlages(plages) {
  let k = 0, max = -1;
  return (pos) => {
    while (k < plages.length && plages[k][0] < pos) max = Math.max(max, plages[k++][1]);
    return pos < max;
  };
}

export function compter(re, t) { let n = 0; for (const _ of t.matchAll(re)) n++; return n; }

// Nombre de lignes : un retour à la ligne final n'en ajoute pas ; un fichier vide en a zéro.
export function compterLignes(t) {
  let n = 1;
  for (let i = 0; i < t.length; i++) if (t.charCodeAt(i) === 10) n++;
  return t.endsWith('\n') ? n - 1 : n;
}

// Caractères autres qu'espaces ou retours à la ligne.
export function pleins(t) { let n = 0; for (let i = 0; i < t.length; i++) if (t.charCodeAt(i) > 32) n++; return n; }

// SQL écrit dans les chaînes d'un programme.
export function sqlDesChaines(chaines) {
  let sql = 0;
  const tables = [], fks = [], citations = new Map(), vues = new Set(), liees = new Set();
  for (const c of chaines) {
    if (c.length < 12 || c.length > 300000 || !/^\s*(?:select|insert|update|delete|replace|with|create|alter|truncate|drop)\b/i.test(c)) continue;
    const r = releverSql(c);
    if (!r.instructions) continue;
    sql += r.instructions;
    for (const t of r.tables) if (!vues.has(t[0].toLowerCase())) { vues.add(t[0].toLowerCase()); tables.push(t); }
    for (const f of r.fks) { const k = JSON.stringify([f[0], f[1]]); if (!liees.has(k)) { liees.add(k); fks.push(f); } }
    for (const c2 of r.citations) { const x = citations.get(c2[0].toLowerCase()); if (x) { x[1] |= c2[1]; x[2] |= c2[2]; x[3] |= c2[3]; } else citations.set(c2[0].toLowerCase(), c2); }
  }
  return { sql, tables, fks, citations: [...citations.values()] };
}
