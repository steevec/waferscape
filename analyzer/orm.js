// Déclarations statiques. Les motifs cherchent dans le masque (sans chaînes ni commentaires).
// On ne revient au texte d'origine qu'à l'emplacement d'un argument ou d'un nom de table.
function declarer(e, nom, colonnes, cibles) {
  e.tables.push([nom, colonnes, cibles.length]);
  e.citations.push([nom, 0, 0, 0]);
  for (const cible of cibles) e.fks.push([nom.toLowerCase(), cible.toLowerCase()]);
}

function litteral(code, debut) {
  return /^\s*(['"])([\w.-]+)\1/.exec(code.slice(debut))?.[2];
}

// Convention de constrained() sans argument, pour les pluriels anglais réguliers.
function pluriel(champ) {
  const base = champ.replace(/_id$/, '');
  if (/[^aeiou]y$/.test(base)) return base.slice(0, -1) + 'ies';
  return base + (/(?:s|x|z|ch|sh)$/.test(base) ? 'es' : 's');
}

const CONTRAINTES = new Set(['index', 'unique', 'primary', 'fullText', 'spatialIndex', 'comment']);
const DEUX_COLONNES = new Set([
  'timestamps', 'timestampsTz', 'nullableTimestamps',
  // Une relation polymorphe crée les colonnes _id et _type sans cible fixe.
  'morphs', 'nullableMorphs', 'uuidMorphs', 'nullableUuidMorphs', 'ulidMorphs', 'nullableUlidMorphs',
]);
export function laravel(e, m, code, fermeture) {
  const creation = /\bSchema\s*::\s*create\s*\(/gi;
  for (let appel; (appel = creation.exec(m));) {
    const nom = litteral(code, creation.lastIndex);
    if (!nom) continue;
    const bloc = /^\s*,\s*(?:static\s+)?function\s*\(\s*(?:[\\\w]+\s+)?(\$\w+)\s*\)\s*(?:use\s*\([^)]{0,500}\)\s*)?(?::\s*void\s*)?\{/i.exec(m.slice(creation.lastIndex));
    if (!bloc) continue;
    const debut = creation.lastIndex + bloc[0].length, fin = fermeture(debut - 1);
    creation.lastIndex = fin + 1;
    let colonnes = 0;
    const cibles = [];
    for (const ligne of m.slice(debut, fin).matchAll(/[^;]+/g)) {
      const s = ligne[0], pos = debut + ligne.index;
      const type = /(\$\w+)\s*->\s*(\w+)\s*\(/.exec(s);
      if (!type || type[1] !== bloc[1]) continue;
      const methode = type[2], argument = pos + type.index + type[0].length;
      const champ = litteral(code, argument);
      if (methode === 'foreign') {
        const cible = /->\s*references\s*\(/.test(s) && /->\s*on\s*\(/.exec(s);
        const table = cible && litteral(code, pos + cible.index + cible[0].length);
        if (table) cibles.push(table);
      } else if (DEUX_COLONNES.has(methode)) colonnes += 2;
      else if (!CONTRAINTES.has(methode) && (champ || /^(id|softDeletes|softDeletesTz|rememberToken)$/.test(methode))) {
        colonnes++;
        const contrainte = methode === 'foreignId' && /->\s*constrained\s*\(/.exec(s);
        if (contrainte) {
          const i = pos + contrainte.index + contrainte[0].length;
          const cible = litteral(code, i) || (/^\s*\)/.test(code.slice(i)) && pluriel(champ));
          if (cible) cibles.push(cible);
        }
      }
    }
    declarer(e, nom, colonnes, cibles);
  }
}

// Seules les virgules au niveau de l'appel séparent les options. Les chaînes et
// commentaires sont masqués dans m, mais les noms entre guillemets restent dans code.
function relationDjango(m, code, debut) {
  let profondeur = 0, argument = debut, nom;
  for (let i = debut; i < m.length; i++) {
    const c = m[i];
    if (!profondeur && (c === ',' || c === ')')) {
      const valeur = code.slice(argument, i);
      const cible = /^\s*(?:(to\s*=)\s*)?(?:(['"])([\w.]+)\2|([a-zA-Z_]\w*(?:\.\w+)*))\s*$/.exec(valeur);
      if (cible && (argument === debut || cible[1])) nom = cible[3] || cible[4];
      if (c === ')') return { nom, fin: i };
      argument = i + 1;
    } else if ('([{'.includes(c)) profondeur++;
    else if (')]}'.includes(c)) profondeur--;
  }
  return { fin: m.length };
}

// Un modèle peut viser un autre fichier. On garde le nom Django dans le cache et on
// applique les db_table de tout le projet lors de la construction du modèle.
export function django(e, m, code, chemin) {
  if (!m.includes('models.Model')) return;
  const dossiers = chemin.split('/').slice(0, -1);
  if (dossiers.at(-1) === 'models') dossiers.pop();
  const app = dossiers.at(-1) || 'app';
  let finRelation = -1;
  let classe, retrait, meta, abstraite, table, colonnes, cibles;
  function terminer() {
    if (classe && !abstraite) {
      const alias = (app + '_' + classe).toLowerCase();
      e.debutFkDjango ??= e.fks.length;
      (e.django ??= []).push([alias, table || alias]);
      declarer(e, table || alias, colonnes, cibles);
    }
    classe = null;
  }
  for (const ligne of m.matchAll(/^[ \t]*(\S[^\n]*)/gm)) {
    if (ligne.index <= finRelation) continue;
    const s = ligne[1], n = ligne[0].length - s.length;
    let pos = ligne.index + n, corps = s;
    if (!n) {
      terminer();
      const entete = /^class\s+(\w+)\s*\(([^()]*)\)\s*:/.exec(s);
      if (!entete || !/(?:^|,)\s*models\.Model\s*(?:,|$)/.test(entete[2])) continue;
      classe = entete[1]; retrait = 0; meta = abstraite = false; table = null; colonnes = 0; cibles = [];
      pos += entete[0].length;
      corps = s.slice(entete[0].length);
    }
    if (!classe) continue;
    if (n && !retrait) retrait = n;
    if (n === retrait) meta = /^class\s+Meta\s*:/.test(s);
    if (meta) {
      if (/^(?:class\s+Meta\s*:\s*)?abstract\s*=\s*True\b/.test(s)) abstraite = true;
      const db = /^(?:class\s+Meta\s*:\s*)?db_table\s*=/.exec(s);
      if (db) table = litteral(code, pos + db[0].length);
    } else if (n === retrait) {
      const champ = /^\s*\w+\s*=\s*models\.(\w+Field|ForeignKey)\s*\(/.exec(corps);
      if (!champ || champ[1] === 'ManyToManyField') continue;
      colonnes++;
      if (champ[1] === 'ForeignKey' || champ[1] === 'OneToOneField') {
        const { nom, fin } = relationDjango(m, code, pos + champ[0].length);
        finRelation = fin;
        if (!nom) continue;
        cibles.push(nom.includes('.') ? nom.replace('.', '_') : app + '_' + (nom === 'self' ? classe : nom));
      }
    }
  }
  terminer();
}

// Les champs dont le type est un modèle sont virtuels. Seul le côté qui porte
// fields: [...] déclare la clé, les colonnes scalaires sont déjà comptées à part.
export function prisma(m, code) {
  const e = { tables: [], fks: [], citations: [] }, modeles = new Map();
  for (const bloc of m.matchAll(/^[ \t]*model\s+(\w+)\s*\{([^{}]*)\}/gm)) {
    const corps = bloc[2], map = /@@map\s*\(/.exec(corps);
    const debut = bloc.index + bloc[0].length - corps.length - 1;
    const nom = map && litteral(code, debut + map.index + map[0].length);
    modeles.set(bloc[1], { nom: nom || bloc[1], corps });
  }
  for (const { nom, corps } of modeles.values()) {
    let colonnes = 0;
    const cibles = [];
    for (const ligne of corps.split('\n')) {
      const champ = /^\s*\w+\s+(\w+)/.exec(ligne);
      if (!champ) continue;
      const cible = modeles.get(champ[1]);
      if (!cible) colonnes++;
      else if (/@relation\s*\([^()]*\bfields\s*:/.test(ligne)) cibles.push(cible.nom);
    }
    declarer(e, nom, colonnes, cibles);
  }
  return e;
}
