// « Enregistrer l'image » : la vue courante en PNG, plus fine que l'écran, sans les panneaux.
// Le nom du fichier et la finesse se calculent sans DOM ni three.js et se testent hors navigateur
// (scripts/image.test.js) ; dessinerNoms et signer reportent sur l'image ce qui, à l'écran, est du HTML.

// Au-delà d'une 4K, les cibles anticrénelées de la scène pèsent plus d'un gigaoctet sur la carte.
const PIXELS_MAX = 3840 * 2160, COTE_MAX = 8192;

// Pixels de l'image par pixel de la page : deux fois la finesse de l'écran, dans les limites de la carte et
// de la mémoire, jamais moins que l'écran lui-même.
export function finesse(largeur, hauteur, ecran, coteCarte = COTE_MAX) {
  const cote = Math.min(COTE_MAX, coteCarte) / Math.max(largeur, hauteur);
  return Math.max(ecran, Math.min(ecran * 2, cote, Math.sqrt(PIXELS_MAX / (largeur * hauteur))));
}

// « mon-projet-2026-12-25.png » : date du poste. Ce qu'un système de fichiers refuse devient un tiret.
export function nomImage(projet, date = new Date()) {
  const propre = projet.normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80);
  const deux = (n) => String(n).padStart(2, '0');
  return `${propre || 'waferscape'}-${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}.png`;
}

// Texte raccourci par « … » pour tenir dans la largeur. mesurer(texte) rend sa largeur.
export function raccourcir(texte, largeur, mesurer) {
  if (mesurer(texte) <= largeur) return texte;
  const lettres = [...texte];
  while (lettres.length && mesurer(lettres.join('').trimEnd() + '…') > largeur) lettres.pop();
  return lettres.join('').trimEnd() + '…';
}

const px = (v) => parseFloat(v) || 0;
function ecrire(ctx, style) {
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  ctx.fillStyle = style.color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}
function plaque(ctx, x, y, l, h, style) {
  const bord = px(style.borderTopWidth);
  ctx.beginPath();
  ctx.roundRect(x + bord / 2, y + bord / 2, l - bord, h - bord, Math.min(px(style.borderTopLeftRadius), h / 2));
  ctx.fillStyle = style.backgroundColor; ctx.fill();
  if (bord) { ctx.strokeStyle = style.borderTopColor; ctx.lineWidth = bord; ctx.stroke(); }
}
// Ligne de base d'un texte centré en hauteur dans sa boîte, comme le fait la page.
function base(ctx, y, h) {
  const m = ctx.measureText('x');
  return y + (h + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
}

// Traits de rappel, noms des bâtiments puis noms des modules, là où la page les montre. ctx est à l'échelle de
// la page. Le secteur survolé n'est pas repris : il vient de la souris, pas de la vue.
export function dessinerNoms(ctx) {
  ctx.lineCap = 'round';
  for (const trace of document.querySelectorAll('.rappels .ombre, .rappels .trait, .rappels .point')) {
    const d = trace.getAttribute('d'), style = getComputedStyle(trace);
    if (!d) continue;
    ctx.strokeStyle = style.stroke; ctx.lineWidth = px(style.strokeWidth); ctx.stroke(new Path2D(d));
  }
  for (const nom of document.querySelectorAll('.nom-batiment:not([hidden]), .etiquette-module')) {
    const r = nom.getBoundingClientRect(), style = getComputedStyle(nom);
    if (!r.width || style.visibility === 'hidden') continue;
    plaque(ctx, r.x, r.y, r.width, r.height, style);
    ecrire(ctx, style);
    ctx.fillText(nom.innerText, r.x + px(style.borderLeftWidth) + px(style.paddingLeft), base(ctx, r.y, r.height));
  }
}

// « WAFERSCAPE » et le nom du projet, à la place du titre de la page, que les noms évitent déjà.
export function signer(ctx, titre, projet) {
  const ligne = titre.querySelector('span'), r = titre.getBoundingClientRect(), style = getComputedStyle(titre), petit = getComputedStyle(ligne);
  const marge = px(style.paddingLeft) + px(style.borderLeftWidth), droite = px(style.paddingRight) + px(style.borderRightWidth);
  const marque = titre.firstChild.data.trim();
  ecrire(ctx, style);
  const l1 = ctx.measureText(marque).width;
  ecrire(ctx, petit);
  const nom = raccourcir(projet, Math.max(l1, r.width - marge - droite), (t) => ctx.measureText(t).width);
  const large = Math.max(l1, ctx.measureText(nom).width) + marge + droite;
  const x = style.textAlign === 'right' ? r.right - large : r.x;
  plaque(ctx, x, r.y, large, r.height, style);
  const s = ligne.getBoundingClientRect(), haut = r.y + px(style.paddingTop) + px(style.borderTopWidth);
  ecrire(ctx, style); ctx.fillText(marque, x + marge, base(ctx, haut, s.y - px(petit.marginTop) - haut));
  ecrire(ctx, petit); ctx.fillText(nom, x + marge, base(ctx, s.y, s.height));
}
