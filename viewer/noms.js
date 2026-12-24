// Noms des bâtiments proches : en s'approchant, les fichiers et les tables se lisent comme les rues d'un plan.
// Choix de ceux qu'on montre, sans DOM ni three.js : se teste hors navigateur (scripts/noms.test.js).
// Chaque limite a deux seuils, un pour apparaître et un, plus souple, pour rester : sans cela un nom posé
// juste à la limite clignoterait à chaque mouvement de la vue.

export const NOMS_MAX = 12, HAUTEUR_NOM = 18;
// Taille du bâtiment à l'écran (diagonale de son emprise, px) ; part de son toit que ses voisins laissent
// voir ; vide autour du nom (px) ; recul de la vue rapporté à celui de la vue d'ensemble, où rien n'est nommé.
export const TAILLE = { apparaitre: 105, rester: 85 };
const VUE = { apparaitre: 0.8, rester: 0.4 }, AIR = { apparaitre: 8, rester: 2 }, RECUL = { apparaitre: 0.72, rester: 0.8 };
// Un nom déjà montré compte comme plus proche du centre : un voisin à peine mieux placé ne le chasse pas.
const FIDELITE = 0.7;

export const assezPres = (recul, deja) => recul < (deja ? RECUL.rester : RECUL.apparaitre);

// Nom à écrire : celui du bâtiment, sans le compte de fichiers d'un bâtiment regroupé (la fiche le donne).
// Trop long, il est coupé au milieu : le début dit le sujet, la fin l'extension ou ce qui distingue deux voisins.
export function nomCourt(e, max = 26) {
  const nom = String(e.name || e.id || e.kind || '');
  const lettres = [...(e.membres ? nom.replace(/ · \d+ (?:tables|files|fichiers)(?= \(\d+\)$|$)/, '') : nom)];
  if (lettres.length <= max) return lettres.join('');
  // Lot « dossier · premier → dernier » : la flèche reste et chaque bout garde son début, qui dit l'ordre alphabétique.
  // Coupé comme un fichier, il se lisait comme un seul nom.
  const lot = e.membres && /^(?:(.*) · )?(.+?) → (.+)$/.exec(lettres.join(''));
  if (lot) {
    const debut = (t, n) => { const c = [...t.split('…')[0]]; return c.length <= n && !t.includes('…') ? t : c.slice(0, n - 1).join('') + '…'; };
    const tete = lot[1] ? debut(lot[1], 9) + ' · ' : '', part = Math.floor((max + 4 - [...tete].length - 3) / 2);
    return tete + debut(lot[2], part) + ' → ' + debut(lot[3], part);
  }
  const fin = Math.floor((max - 1) * 0.42);
  return lettres.slice(0, max - 1 - fin).join('').trimEnd() + '…' + lettres.slice(-fin).join('').trimStart();
}

const touche = (a, b, air) => a.x < b.x + b.l + air && b.x < a.x + a.l + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;

// candidats : [{ id, x, y, l, taille }], x et y au milieu du nom, en px. obstacles : rectangles { x, y, l, h } des noms
// de modules et des panneaux. affiches : identifiants montrés jusqu'ici. partVisible(id) : entre 0 et 1, demandée
// en dernier et seulement pour un nom qui tient, car c'est le calcul le plus cher.
// Rend [{ id, x, y, l, h }], x et y au coin haut gauche ; les plus proches du centre sont servis d'abord.
export function choisirNoms({ candidats, largeur, hauteur, obstacles = [], affiches = new Set(), max = NOMS_MAX, partVisible = () => 1 }) {
  const rang = (c) => Math.hypot(c.x - largeur / 2, c.y - hauteur / 2) * (affiches.has(c.id) ? FIDELITE : 1);
  const poses = [];
  for (const { c } of candidats.map((c) => ({ c, r: rang(c) })).sort((a, b) => a.r - b.r)) {
    if (poses.length >= max) break;
    const seuil = affiches.has(c.id) ? 'rester' : 'apparaitre', air = AIR[seuil];
    if (c.taille < TAILLE[seuil]) continue;
    const nom = { id: c.id, x: c.x - c.l / 2, y: c.y - HAUTEUR_NOM / 2, l: c.l, h: HAUTEUR_NOM };
    if (nom.x < air || nom.y < air || nom.x + nom.l > largeur - air || nom.y + nom.h > hauteur - air) continue;
    if (obstacles.some((o) => touche(nom, o, air)) || poses.some((p) => touche(nom, p, air))) continue;
    if (partVisible(c.id) < VUE[seuil]) continue;
    poses.push(nom);
  }
  return poses;
}
