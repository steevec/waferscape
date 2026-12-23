// Waferscape — SQL : tables définies, clés étrangères, tables nommées par les requêtes.
//
// Sources, de la plus sûre à la plus déduite :
//   1. « CREATE TABLE » (fichier .sql ou chaîne d'un programme) : colonnes et clés étrangères LUES ;
//   2. tables nommées par INSERT INTO / UPDATE / DELETE FROM / JOIN : ce sont des tables, sans schéma ;
//   3. tables nommées seulement par « FROM » : le modèle ne les garde que si au moins deux fichiers
//      les nomment, car une chaîne de programme qui commence par « select » n'est pas toujours du SQL.
// Ce n'est pas un analyseur SQL : vues, procédures stockées et triggers ne sont pas suivis, et un nom
// de table égal à un mot de la langue (list, data…) est écarté, faute de pouvoir le distinguer d'une
// phrase.

// Nom de table : « users », « db.users », « `db`.`users` », « [dbo].[Users] », « "public"."users" ».
const NOM = '((?:[`"\\[]?[\\w$]+[`"\\]]?)(?:\\.(?:[`"\\[]?[\\w$]+[`"\\]]?))*)';

const SYSTEMES = new Set(['information_schema', 'pg_catalog', 'pg_toast', 'mysql', 'performance_schema', 'sys', 'sqlite_master', 'sqlite_temp_master']);

// Mots qui ne sont jamais un nom de table : mots-clés SQL et petits mots anglais ou français qu'un
// « select … from … » en prose traîne après son FROM.
const MOTS = new Set((
  'select from where join left right inner outer cross natural straight_join on as and or not null set values into ' +
  'group order by limit having union all distinct case when then else end is in like between if exists table tables ' +
  'the a an this that your my our its le la les un une des du de ce cette ces avec pour dans sur pas plus sont est ' +
  'vous nous ils elles they them their there here what which who how why when where to of for at list data results ' +
  'database db django_migrations sqlite_sequence'
).split(/\s+/));

// Renvoie le nom de table nu (« users »), ou null si ce n'en est pas un.
export function nomTable(brut) {
  if (!brut) return null;
  const eclats = brut.split('.').map((p) => p.replace(/[`"[\]]/g, ''));
  const nom = eclats[eclats.length - 1];
  if (eclats.length > 1 && SYSTEMES.has(eclats[0].toLowerCase())) return null;
  return nom.length >= 2 && /^[A-Za-z_]\w*$/.test(nom) && !MOTS.has(nom.toLowerCase()) && !SYSTEMES.has(nom.toLowerCase()) ? nom : null;
}

const CREATE = new RegExp(`^\\s*CREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:GLOBAL\\s+|LOCAL\\s+)?(?:TEMP(?:ORARY)?\\s+|UNLOGGED\\s+|VIRTUAL\\s+|DYNAMIC\\s+|SET\\s+|MULTISET\\s+|SHARDED\\s+|DISTRIBUTED\\s+)*TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${NOM}\\s*(?:USING\\s+\\w+\\s*)?\\(`, 'i');
const ALTER = new RegExp(`^\\s*ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+|ONLY\\s+)?${NOM}`, 'i');
const FK = new RegExp(`\\bADD\\s+(?:CONSTRAINT\\s+\\S+?\\s+)?FOREIGN\\s+KEY\\s*\\([^)]*\\)\\s*REFERENCES\\s+${NOM}`, 'gi');
const COLONNE_AJOUTEE = /\bADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?!CONSTRAINT\b|FOREIGN\b|PRIMARY\b|UNIQUE\b|INDEX\b|KEY\b|CHECK\b|PENDING\b|PERIOD\b|SUPPLEMENTAL\b)(?:[`"[]?)([A-Za-z_]\w*)/gi;
const INSERT = new RegExp(`^\\s*(?:INSERT\\s+(?:IGNORE\\s+|LOW_PRIORITY\\s+|DELAYED\\s+|HIGH_PRIORITY\\s+|OVERWRITE\\s+|OR\\s+(?:IGNORE|REPLACE|UPDATE)\\s+)*INTO|REPLACE\\s+INTO|UPSERT\\s+INTO|MERGE\\s+INTO)\\s+${NOM}`, 'i');
const UPDATE = new RegExp(`^\\s*UPDATE\\s+(?:ONLY\\s+)?(?:LOW_PRIORITY\\s+|IGNORE\\s+|OR\\s+\\w+\\s+)*${NOM}\\s*(?:(?:AS\\s+)?[A-Za-z_]\\w*\\s*)?(?:,\\s*${NOM}\\s*(?:(?:AS\\s+)?[A-Za-z_]\\w*\\s*)?)*SET\\b`, 'i');
const DELETE = new RegExp(`^\\s*DELETE\\s+(?:LOW_PRIORITY\\s+|QUICK\\s+|IGNORE\\s+)*FROM\\s+${NOM}`, 'i');
const VIDE = new RegExp(`^\\s*(?:TRUNCATE\\s+(?:TABLE\\s+)?|RENAME\\s+TABLE\\s+TO\\s+|LOCK\\s+TABLES?\\s+)${NOM}`, 'i');
const DROP = new RegExp(`^\\s*DROP\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?${NOM}`, 'i');
const INDEX = new RegExp(`^\\s*CREATE\\s+(?:UNIQUE\\s+|FULLTEXT\\s+|SPATIAL\\s+|CLUSTERED\\s+|NONCLUSTERED\\s+)?INDEX\\s+(?:CONCURRENTLY\\s+)?(?:IF\\s+NOT\\s+EXISTS\\s+)?\\S+?\\s+ON\\s+(?:ONLY\\s+)?${NOM}`, 'i');
const LECTURE = new RegExp(`\\b(FROM|JOIN)\\s+${NOM}`, 'gi');
const SUITE = /^\s*(?:(?:as\s+)?[\w$]+\s*)?,\s*([^\s,;()]{2,64})/i;
const SELECT = /\bSELECT\b|\bWITH\b/i;
const REFERENCE = new RegExp(`\\bREFERENCES\\s+${NOM}`, 'i');

// Indice de la parenthèse fermant celle qui est à `p` (guillemets respectés).
function fermante(s, p) {
  let prof = 0, q = '';
  for (let i = p; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') { i++; continue; }
      if (c === q) { if (s[i + 1] === q) { i++; continue; } q = ''; }
      continue;
    }
    if (c === '\'' || c === '"' || c === '`') { q = c; continue; }
    if (c === '(') prof++;
    else if (c === ')' && --prof === 0) return i;
  }
  return s.length;
}

// Définitions de colonnes et de clés : séparées par des virgules de premier niveau.
function decouper(corps) {
  const defs = []; let prof = 0, q = '', debut = 0;
  for (let i = 0; i <= corps.length; i++) {
    const c = corps[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '\'' || c === '"' || c === '`') { q = c; continue; }
    if (c === '(') prof++;
    else if (c === ')') prof--;
    else if ((c === ',' && prof === 0) || i === corps.length) { const d = corps.slice(debut, i).trim(); if (d) defs.push(d); debut = i + 1; }
  }
  return defs;
}

function citer(r, brut, lecture, ecriture, jointure) {
  const nom = nomTable(brut);
  if (!nom) return false;
  const c = r.citations.get(nom.toLowerCase()) || [nom, 0, 0, 0];
  if (lecture) c[1] = 1;
  if (ecriture) c[2] = 1;
  if (jointure) c[3] = 1;
  r.citations.set(nom.toLowerCase(), c);
  return true;
}

// WITH et UPDATE : suivre les parenthèses hors chaînes et ignorer la comparaison IS DISTINCT FROM.
const DETAIL = new RegExp(LECTURE.source + /|\bIS\s+(?:NOT\s+)?DISTINCT\s+FROM\b|\b(?:WITH|SELECT)\b|[()]|'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*"|`[^`]*`|\[[^\]]*\]/.source, 'gi');
const DEFINITION = /\s*[`"\[]?([\w$]+)[`"\]]?\s*(?:\([^()]*\)\s*)?AS(?:\s+(?:NOT\s+)?MATERIALIZED)?\s*\(/iy;

// « FROM a, b JOIN c » : chaque table lue est citée ; un JOIN seul vaut preuve d'existence.
function lectures(s, r, update = false) {
  const re = update || /\bWITH\b/i.test(s) ? DETAIL : LECTURE;
  const avecDefinitions = /^\s*WITH\b/i.test(s);
  // Chaque niveau ne retire à sa fermeture que les alias qu'il a rendus visibles.
  const alias = new Set(), pile = [{ noms: [] }];
  function ajouter(nom) {
    if (nom && !alias.has(nom)) {
      alias.add(nom);
      pile.at(-1).noms.push(nom);
    }
  }
  function definition(pos, recursive) {
    DEFINITION.lastIndex = pos;
    const d = DEFINITION.exec(s);
    if (!d) return;
    const nom = d[1].toLowerCase();
    // Sans RECURSIVE, le corps peut encore lire la table physique de même nom.
    if (recursive) ajouter(nom);
    pile.push({ noms: [], nom, recursive });
    re.lastIndex = DEFINITION.lastIndex;
  }
  function lire(brut, jointure) {
    if (alias.size && !brut.includes('.') && alias.has(brut.replace(/[`"[\]]/g, '').toLowerCase())) return;
    if (citer(r, brut, true, false, jointure)) n++;
  }
  let n = 0, m;
  re.lastIndex = 0;
  while ((m = re.exec(s))) {
    if (m[1]) {
      // EXTRACT(YEAR FROM date_achat) ne fournit pas de table à UPDATE.
      if (pile.at(-1).expression && m[1].toUpperCase() === 'FROM') continue;
      lire(m[2], m[1].toUpperCase() === 'JOIN');
      let pos = re.lastIndex, suite;
      while ((suite = SUITE.exec(s.slice(pos, pos + 80)))) { lire(suite[1], false); pos += suite[0].length; }
    } else if (m[0] === '(') pile.push({ noms: [], expression: update });
    else if (m[0].length === 6 && m[0].toUpperCase() === 'SELECT') pile.at(-1).expression = false;
    else if (m[0] === ')' && pile.length > 1) {
      const portee = pile.pop();
      for (const nom of portee.noms) alias.delete(nom);
      if (portee.nom) {
        ajouter(portee.nom);
        const suite = /^\s*,/.exec(s.slice(re.lastIndex));
        if (suite) definition(re.lastIndex + suite[0].length, portee.recursive);
        else if (avecDefinitions && pile.length === 1) {
          // La dernière définition de premier niveau précède le verbe principal.
          const corps = s.slice(re.lastIndex);
          const modification = UPDATE.exec(corps);
          update = !!modification;
          const cible = modification || INSERT.exec(corps) || DELETE.exec(corps);
          if (cible && citer(r, cible[1], true, true, false)) n++;
        }
      }
    } else if (m[0].length === 4 && m[0].toUpperCase() === 'WITH') {
      const rec = /^\s+RECURSIVE\b/i.exec(s.slice(re.lastIndex));
      definition(re.lastIndex + (rec ? rec[0].length : 0), !!rec);
    }
  }
  return n;
}

function traiter(s, r) {
  let m = CREATE.exec(s);
  if (m) {
    const nom = nomTable(m[1]), p = m.index + m[0].length - 1;
    if (nom) {
      const t = r.tables.get(nom.toLowerCase()) || [nom, 0, 0];
      for (const d of decouper(s.slice(p + 1, fermante(s, p)))) {
        if (/^(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\b/i.test(d)) continue;
        if (/^(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\b/i.test(d)) {
          t[2]++;
          const ref = REFERENCE.exec(d);
          const vers = ref && nomTable(ref[1]);
          if (vers) r.fks.add(nom.toLowerCase() + '>' + vers.toLowerCase());
          continue;
        }
        if (/^(?:CONSTRAINT|UNIQUE\b|KEY\b|INDEX\b|FULLTEXT\b|SPATIAL\b|CHECK\b|EXCLUDE\b|PRIMARY\b|LIKE\b|PERIOD\b|FOREIGN\b|SUPPLEMENTAL\b)/i.test(d)) continue;
        if (/^[`"[]?([A-Za-z_]\w*)[`"\]]?(?:\s[\s\S]*)?$/.test(d)) {
          t[1]++;
          const ref = REFERENCE.exec(d);
          const vers = ref && nomTable(ref[1]);
          if (vers) { t[2]++; r.fks.add(nom.toLowerCase() + '>' + vers.toLowerCase()); }
        }
      }
      r.tables.set(nom.toLowerCase(), t);
    }
    if (SELECT.test(s.slice(p + 1))) lectures(s.slice(p), r);
    r.instructions++;
    return;
  }
  m = ALTER.exec(s);
  if (m) {
    const nom = nomTable(m[1]);
    if (!nom) return;
    let vers, change = false;
    FK.lastIndex = 0;
    while ((vers = FK.exec(s))) { const v = nomTable(vers[1]); if (v) { r.fks.add(nom.toLowerCase() + '>' + v.toLowerCase()); citer(r, nom, false, false, true); change = true; } }
    let n = 0;
    COLONNE_AJOUTEE.lastIndex = 0;
    while (COLONNE_AJOUTEE.exec(s)) n++;
    if (n) {
      const t = r.tables.get(nom.toLowerCase());
      if (t) t[1] += n;
      citer(r, nom, false, true, false);
      change = true;
    }
    if (change) r.instructions++;
    return;
  }
  for (const re of [INSERT, UPDATE, DELETE, VIDE]) {
    m = re.exec(s);
    if (!m) continue;
    if (nomTable(m[1])) {
      // Écrire une table, c'est aussi la lire.
      citer(r, m[1], true, true, false);
      if (re === UPDATE || SELECT.test(s)) lectures(s, r, re === UPDATE);
      r.instructions++;
    }
    return;
  }
  m = DROP.exec(s);
  if (m) {
    if (citer(r, m[1], false, false, false)) r.instructions++;
    return;
  }
  m = INDEX.exec(s);
  if (m) {
    if (nomTable(m[1])) { citer(r, m[1], true, false, false); r.instructions++; }
    return;
  }
  if (SELECT.test(s) && lectures(s, r)) r.instructions++;
}

// Relève les tables d'un texte SQL (fichier .sql déjà masqué, ou chaîne d'un programme).
// Rend { tables: [[nom, colonnes, clésÉtrangères]], fks: [[table, tableVisée]],
//        citations: [[nom, lue, écrite, jointe]], instructions } : `instructions` compte les
//        instructions où au moins une table est reconnue.
export function releverSql(texte) {
  const r = { tables: new Map(), fks: new Set(), citations: new Map(), instructions: 0 };
  let debut = 0, q = '';
  for (let i = 0, n = texte.length; i <= n; i++) {
    const c = texte[i];
    if (q) {
      if (c === '\\') { i++; continue; }
      if (c === q) { if (texte[i + 1] === q) { i++; continue; } q = ''; }
      continue;
    }
    if (c === '\'' || c === '"' || c === '`') { q = c; continue; }
    if (c === ';' || i === n) { if (i > debut) traiter(texte.slice(debut, i), r); debut = i + 1; }
  }
  return {
    tables: [...r.tables.values()],
    fks: [...r.fks].map((f) => f.split('>')),
    citations: [...r.citations.values()],
    instructions: r.instructions,
  };
}
