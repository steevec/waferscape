// Les noms relevés sont relatifs à la racine des vues, sauf les inclusions EJS locales.
import { finChaine, Masque } from './texte.js';

// Un commentaire non fermé masque la fin du fichier sans la reparcourir à chaque ouverture.
export function sansCommentaires(texte, blade) {
  const debut = blade ? /{{--|<!--/g : /{#|<!--|{%-?\s*comment\b/g;
  const masque = new Masque(texte);
  let r;
  while ((r = debut.exec(texte))) {
    const fin = r[0] === '<!--' ? /-->/g : blade ? /--}}/g : r[0] === '{#' ? /#}/g : /{%-?\s*endcomment\s*-?%}/g;
    fin.lastIndex = debut.lastIndex;
    debut.lastIndex = fin.test(texte) ? fin.lastIndex : texte.length;
    masque.blanc(r.index, debut.lastIndex);
  }
  return masque.texte();
}

// Exiger le séparateur après le littéral exclut les concaténations. Les noms qualifiés
// d'un paquet (notifications::…), interpolés ou calculés ne désignent pas un fichier sûr.
function litteral(code, position) {
  const motif = /\s*(['"])([\p{L}\p{N}_/-]+(?:\.[\p{L}\p{N}_/-]+)*)\1\s*(?=[,)\]])/uy;
  motif.lastIndex = position;
  const r = motif.exec(code);
  return r && { nom: r[2], fin: motif.lastIndex };
}

// La condition peut elle-même contenir des appels, des tableaux et des virgules entre guillemets.
function apresCondition(t, i) {
  let profondeur = 0;
  while (i < t.length) {
    const c = t[i++];
    if (c === '"' || c === "'") i = finChaine(t, i - 1, c, false);
    else if ('([{'.includes(c)) profondeur++;
    else if (')]}'.includes(c)) {
      if (!profondeur) break;
      profondeur--;
    }
    else if (c === ',' && !profondeur) break;
  }
  return i;
}

export function vuesPhp(e, m, code, blade) {
  const vues = new Set();
  for (const r of m.matchAll(/->\s*render(?:View)?\s*\(/gi)) {
    const vue = litteral(code, r.index + r[0].length);
    if (vue && /\.twig$/i.test(vue.nom)) vues.add(vue.nom);
  }
  const ajouter = (r) => { if (r) vues.add(r.nom.replaceAll('.', '/') + '.blade.php'); };
  for (const r of m.matchAll(/(?<![\w$>:])(?:view|View\s*::\s*make|response\s*\(\s*\)\s*->\s*view)\s*\(/gi)) {
    ajouter(litteral(code, r.index + r[0].length));
  }
  if (blade) {
    const directive = /(?<!@)@(extends|include|includeIf|includeWhen|includeUnless|includeFirst|each|component)\s*\(/g;
    let r;
    while ((r = directive.exec(blade))) {
      if (r[1] === 'includeWhen' || r[1] === 'includeUnless') {
        directive.lastIndex = apresCondition(blade, directive.lastIndex);
        if (blade[directive.lastIndex - 1] !== ',') continue;
      }
      if (r[1] !== 'includeFirst') {
        ajouter(litteral(blade, directive.lastIndex));
        continue;
      }
      const liste = /\s*\[/y;
      liste.lastIndex = directive.lastIndex;
      if (!liste.test(blade)) continue;
      let i = liste.lastIndex;
      while (i < blade.length) {
        const vue = litteral(blade, i);
        if (!vue) break;
        ajouter(vue);
        if (blade[vue.fin] !== ',') break;
        i = vue.fin + 1;
      }
    }
    for (const x of blade.matchAll(/<x-([\w.-]+)(?=[\s/>])/g)) ajouter({ nom: 'components.' + x[1] });
  }
  if (vues.size) e.gabarits = [...vues];
}

export function vuesPython(e, m, code) {
  if (!/\b(?:render|TemplateResponse|render_template|get_template|render_to_string|template_name)\b/.test(m)) return;
  const vues = new Set();
  // Les deux masques ont les mêmes positions. Repérer l'appel hors chaîne dans m, puis
  // lire son argument dans code. Une pile évite de relire chaque appel imbriqué.
  const pile = [];
  for (const r of m.matchAll(/\b(render|TemplateResponse|render_template|get_template|render_to_string)\s*\(|\btemplate_name\s*=(?!=)|[()[\]{},]/g)) {
    const i = r.index + r[0].length;
    if (r[0].startsWith('template_name')) {
      const nom = /\s*(['"])([\p{L}\p{N}_./-]+)\1[ \t]*(?=[,);]|\r?$)/muy;
      nom.lastIndex = i;
      const x = nom.exec(code);
      if (x) vues.add(x[2]);
      continue;
    }
    if (')]}'.includes(r[0])) { pile.pop(); continue; }
    if (r[0] === ',') {
      if (!pile.at(-1)) continue;
      pile[pile.length - 1] = false;
    } else {
      const second = r[1] === 'render' || r[1] === 'TemplateResponse';
      pile.push(second);
      if (!r[1] || second) continue;
    }
    const vue = litteral(code, i);
    if (vue) vues.add(vue.nom);
  }
  if (vues.size) e.gabarits = [...vues];
}

export function vuesExpress(e, m, code) {
  const vues = new Set();
  for (const r of m.matchAll(/\b(?:res|response)\s*\.\s*render\s*\(/g)) {
    const vue = litteral(code, r.index + r[0].length);
    if (vue) vues.add(nomEjs(vue.nom));
  }
  if (vues.size) e.gabarits = [...vues];
}

const nomEjs = nom => /\.ejs$/i.test(nom) ? nom : nom + '.ejs';
const directive = /\{%[-~]?\s*(?:extends|include|embed|import|from)\s+(['"])([\p{L}\p{N}_./-]+)\1\s*(?=[-~]?%\}|(?:import|as|with|without|only|ignore)\b)/gu;

export function vuesHtml(e, texte) {
  const vues = new Set();
  for (const r of texte.matchAll(directive)) vues.add(r[2]);
  if (vues.size) e.gabarits = [...vues];
}

// Lire les références dans les seuls blocs de code, puis les masquer avant le
// comptage HTML. Une ouverture sans fermeture consomme le reste du fichier.
export function pageGabarit(e, texte, ejs, masquerJs) {
  const vues = new Set(), masque = new Masque(texte);
  const debut = ejs ? /<!--|<%/g : /<!--|{[{%#]/g;
  const instruction = new RegExp(directive, 'uy');
  let r;
  while ((r = debut.exec(texte))) {
    const html = r[0] === '<!--', i = debut.lastIndex;
    const fin = html ? '-->' : ejs ? '%>' : r[0] === '{{' ? '}}' : r[0][1] + '}';
    const j = texte.indexOf(fin, i);
    debut.lastIndex = j < 0 ? texte.length : j + fin.length;
    masque.blanc(r.index, debut.lastIndex);
    if (j < 0 || html || r[0] === '{#' || (ejs && '#%'.includes(texte[i]))) continue;
    if (r[0] === '{%') {
      instruction.lastIndex = r.index;
      const vue = instruction.exec(texte);
      if (vue) vues.add(vue[2]);
    }
    const bloc = texte.slice(i, j);
    if (!bloc.includes('include')) continue;
    // Ignorer les chaînes (et les commentaires JS) sans décaler les arguments.
    const code = ejs ? masquerJs(bloc, true).m : bloc;
    const appels = /['"]|(?<![\w$.])include\s*\(/g;
    let appel;
    while ((appel = appels.exec(code))) {
      if (appel[0].length === 1) {
        appels.lastIndex = finChaine(code, appel.index, appel[0], false);
        continue;
      }
      const nom = /\s*(['"])([\p{L}\p{N}_./-]+)\1\s*(?=[,)])/uy;
      nom.lastIndex = appels.lastIndex;
      const vue = nom.exec(bloc);
      if (vue) vues.add(ejs ? nomEjs(vue[2]) : vue[2]);
    }
  }
  if (vues.size) e.gabarits = [...vues];
  return masque.texte();
}
