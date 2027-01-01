import { joindreRoute } from './routeurs.js';
import { doctrine } from './orm.js';

// Même découpage pour #[A, B(...)] et les arguments de B. Les virgules des
// chaînes sont masquées, celles des tableaux et appels restent à leur niveau.
function liste(m, debut) {
  const morceaux = [];
  let niveau = 0;
  for (let i = debut; i < m.length; i++) {
    const c = m[i];
    if (!niveau && (c === ',' || c === ']' || c === ')')) {
      morceaux.push([debut, i]);
      if (c !== ',') return { morceaux, fin: i + 1 };
      debut = i + 1;
    } else if ('([{'.includes(c)) niveau++;
    else if (')]}'.includes(c)) niveau--;
  }
}

function attribut(e, m, code, debut, fin) {
  const tete = /^\s*([\\\w]+)\s*(\()?/.exec(m.slice(debut, fin));
  if (!tete) return;
  const brut = tete[1].toLowerCase();
  const nom = brut.replace(/^[^\\]+/, (n) => Object.hasOwn(e.alias || {}, n) ? e.alias[n] : n).replace(/^\\/, '');
  const route = /^(?:symfony\\component\\routing\\(?:attribute|annotation)\\)?route$/.test(nom);
  const orm = /^(?:doctrine\\orm\\mapping|orm)\\(\w+)$/.exec(nom);
  const template = /^(?:symfony\\bridge\\twig\\attribute\\)?template$/.test(nom);
  if (!route && !orm && !template) return;
  const args = new Map();
  if (tete[2]) {
    const appel = liste(m, debut + tete[0].length);
    if (!appel || appel.fin > fin) return;
    for (const [i, j] of appel.morceaux) {
      const valeur = code.slice(i, j).trim();
      if (!valeur) continue;
      const cle = /^(\w+)\s*:(?!:)\s*/.exec(valeur);
      if (cle) args.set(cle[1], valeur.slice(cle[0].length));
      else args.set(args.size, valeur);
    }
  }
  return { nom: route ? 'route' : template ? 'template' : orm[1], args };
}

// Indexer par position de la déclaration, même avec plusieurs groupes consécutifs.
function relever(e, m, code) {
  const groupes = new Map();
  const vues = new Set(e.gabarits);
  let i = 0;
  while ((i = m.indexOf('#[', i)) >= 0) {
    const groupe = liste(m, i + 2);
    if (!groupe) break;
    const attributs = groupes.get(i) || [];
    groupes.delete(i);
    for (const [a, b] of groupe.morceaux) {
      const lu = attribut(e, m, code, a, b);
      if (lu?.nom === 'template') {
        const vue = /^(['"])([\p{L}\p{N}_./-]+\.twig)\1$/iu.exec(lu.args.get('template') ?? lu.args.get(0));
        if (vue) vues.add(vue[2]);
      } else if (lu) attributs.push(lu);
    }
    i = groupe.fin;
    while (i < m.length && /\s/.test(m[i])) i++;
    if (attributs.length) groupes.set(i, attributs);
  }
  if (vues.size) e.gabarits = [...vues];
  return groupes;
}

function adresse({ args }) {
  const chemin = args.get('path') ?? args.get(0) ?? "''";
  const s = /^(['"])([^'"\\$\s]{0,200})\1$/.exec(chemin)?.[2];
  if (s === undefined || s.startsWith('//')) return null;
  return s.startsWith('/') ? s : '/' + s;
}

export function attributsPhp(e, m, code, types, candidats, chemins) {
  const groupes = relever(e, m, code);
  const suite = groupes.entries();
  let courant = suite.next().value, k = 0;
  const methode = /(?:(?:public|protected|private|abstract|final|static)\s+)*function\b/y;
  const propriete = /(?:(?:public|private|protected|readonly|static|var)\s+)+(?:\??([\p{L}\p{N}_\\]+)\s*)?\$/uy;
  for (const [classe, debut, fin, pos] of types) {
    const tete = groupes.get(pos) || [];
    const route = tete.find((a) => a.nom === 'route');
    const prefixe = route ? adresse(route) : '';
    const champs = [];
    let routeMethode = false;
    while (courant && courant[0] < fin) {
      const [i, attributs] = courant;
      courant = suite.next().value;
      if (i <= debut) continue;
      methode.lastIndex = propriete.lastIndex = i;
      if (methode.test(m)) {
        for (const a of attributs) if (a.nom === 'route') {
          routeMethode = true;
          const chemin = adresse(a);
          if (prefixe !== null && chemin !== null) chemins.add(joindreRoute(prefixe, chemin));
        }
      } else {
        const champ = propriete.exec(m);
        if (champ) champs.push({ type: champ[1], attributs });
      }
    }
    // Un contrôleur invocable peut porter son unique route sur la classe.
    while (k < candidats.length && candidats[k].pos < fin) {
      const c = candidats[k++];
      if (c.pos > debut && c.nom === '__invoke' && prefixe && !routeMethode) chemins.add(prefixe);
    }
    if (tete.some((a) => a.nom === 'entity')) doctrine(e, classe, tete, champs);
  }
}
