/**
 * Nettoyage d'une page avant la lecture (OCR) : les points isolés d'une photocopie, d'un fax ou d'une vitre
 * de scanner poussiéreuse sont effacés. Tesseract les prend sinon pour des lettres, des virgules ou des
 * apostrophes, et le texte se couvre de signes.
 *
 * Un point est effacé s'il est petit, bien noir ET loin de toute lettre : le point d'un « i », un accent, une
 * virgule ou le point final d'une phrase touchent presque une lettre et restent en place ; les deux points
 * d'un « : » posé après un blanc aussi. Les traces grises (encre pâle, papier jauni) ne sont pas touchées.
 * Seule une page vraiment mouchetée est nettoyée : sur un scan propre, rien ne change.
 * Sans dépendance : utilisé par la page (components/ocr.ts) et par les tests.
 */

/**
 * pixels : image RVBA (ImageData.data), modifiée sur place. Renvoie le nombre de points effacés.
 */
export function retirerPoussieres(pixels: Uint8ClampedArray, largeur: number, hauteur: number): number {
  const n = largeur * hauteur;
  if (n === 0) return 0;
  // Pixels sombres, et leur gris (0 noir, 255 blanc).
  const noir = new Uint8Array(n);
  const gris = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    gris[i] = pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114;
    noir[i] = gris[i] < 140 ? 1 : 0;
  }

  // Taches de pixels sombres qui se touchent (8 voisins).
  const tache = new Int32Array(n).fill(-1);
  const pile = new Int32Array(n);
  const aires: number[] = [];
  const boites: number[] = []; // x0, y0, x1, y1 par tache
  const plusNoir: number[] = [];
  for (let depart = 0; depart < n; depart++) {
    if (!noir[depart] || tache[depart] >= 0) continue;
    const t = aires.length;
    let aire = 0;
    let x0 = largeur, y0 = hauteur, x1 = 0, y1 = 0;
    let haut = 0;
    let fonce = 255;
    pile[haut++] = depart;
    tache[depart] = t;
    while (haut) {
      const i = pile[--haut];
      aire++;
      if (gris[i] < fonce) fonce = gris[i];
      const x = i % largeur;
      const y = (i - x) / largeur;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= hauteur) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= largeur) continue;
          const j = yy * largeur + xx;
          if (noir[j] && tache[j] < 0) {
            tache[j] = t;
            pile[haut++] = j;
          }
        }
      }
    }
    aires.push(aire);
    boites.push(x0, y0, x1, y1);
    plusNoir.push(fonce);
  }
  if (!aires.length) return 0;

  // Mesures rapportées à la largeur de la page (1 700 pixels pour une page A4 lue à 200 points par pouce).
  const k = largeur / 1700;
  const aireMax = Math.max(4, Math.round(60 * k * k));
  const coteMax = Math.max(2, Math.round(12 * k));
  const rayon = Math.max(3, Math.round(12 * k));
  const petite = (t: number) =>
    aires[t] <= aireMax && boites[4 * t + 2] - boites[4 * t] < coteMax && boites[4 * t + 3] - boites[4 * t + 1] < coteMax;

  // Pixels des lettres (taches qui ne sont pas petites), en table cumulée pour compter vite dans un carré.
  const l1 = largeur + 1;
  const cumul = new Uint32Array(l1 * (hauteur + 1));
  for (let y = 0; y < hauteur; y++) {
    let ligne = 0;
    for (let x = 0; x < largeur; x++) {
      const i = y * largeur + x;
      if (noir[i] && !petite(tache[i])) ligne++;
      cumul[(y + 1) * l1 + x + 1] = cumul[y * l1 + x + 1] + ligne;
    }
  }
  const lettresDans = (x0: number, y0: number, x1: number, y1: number) => {
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(largeur - 1, x1);
    y1 = Math.min(hauteur - 1, y1);
    return cumul[(y1 + 1) * l1 + x1 + 1] - cumul[y0 * l1 + x1 + 1] - cumul[(y1 + 1) * l1 + x0] + cumul[y0 * l1 + x0];
  };

  // Points isolés : petits, bien noirs, sans lettre autour.
  const isoles: number[] = [];
  for (let t = 0; t < aires.length; t++) {
    if (!petite(t) || plusNoir[t] >= 100) continue;
    const [x0, y0, x1, y1] = boites.slice(4 * t, 4 * t + 4);
    if (lettresDans(x0 - rayon, y0 - rayon, x1 + rayon, y1 + rayon) === 0) isoles.push(t);
  }
  // Un scan propre n'a que quelques points isolés (deux-points, points de suite) : il est laissé tel quel.
  if (isoles.length < 600 * k * k) return 0;

  // Les deux points d'un « : » ou d'un « ; » : deux petites taches l'une au-dessus de l'autre.
  const centre = (t: number) => [(boites[4 * t] + boites[4 * t + 2]) / 2, (boites[4 * t + 1] + boites[4 * t + 3]) / 2];
  const parColonne = new Map<number, number[]>();
  const pas = Math.max(2, Math.round(3 * k));
  for (const t of isoles) {
    const c = Math.round(centre(t)[0] / pas);
    parColonne.set(c, [...(parColonne.get(c) ?? []), t]);
  }
  const garder = new Set<number>();
  for (const t of isoles) {
    const [cx, cy] = centre(t);
    const c = Math.round(cx / pas);
    for (const u of [...(parColonne.get(c - 1) ?? []), ...(parColonne.get(c) ?? []), ...(parColonne.get(c + 1) ?? [])]) {
      if (u === t) continue;
      const [ux, uy] = centre(u);
      const dy = Math.abs(uy - cy);
      if (Math.abs(ux - cx) > 2 * k + 1 || dy < 5 * k || dy > 14 * k) continue;
      // Un vrai « : » suit un mot de la même ligne (« Objet : »), à quelques lettres de distance.
      const haut = Math.min(boites[4 * t + 1], boites[4 * u + 1]);
      const bas = Math.max(boites[4 * t + 3], boites[4 * u + 3]);
      if (lettresDans(Math.round(cx - 5 * rayon), haut, Math.round(cx), bas)) {
        garder.add(t);
        garder.add(u);
      }
    }
  }

  const effacer = new Uint8Array(aires.length);
  let effaces = 0;
  for (const t of isoles) {
    if (garder.has(t)) continue;
    effacer[t] = 1;
    effaces++;
  }
  if (!effaces) return 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    if (tache[i] >= 0 && effacer[tache[i]]) pixels[p] = pixels[p + 1] = pixels[p + 2] = 255;
  }
  return effaces;
}

/**
 * Traits épaissis (photocopie de photocopie, fax) : les boucles des « e », « a », « o » se bouchent et l'OCR
 * ne reconnaît plus les lettres. Sur une page en noir et blanc francs (presque pas de gris), si l'épaisseur
 * courante des traits dépasse nettement celle d'un texte imprimé, les traits sont amincis d'un pixel de
 * chaque côté. Une photo floue, aux traits épais mais gris sur les bords, n'est pas touchée.
 * pixels : image RVBA, modifiée sur place. Renvoie vrai si la page a été amincie.
 */
export function affinerTraits(pixels: Uint8ClampedArray, largeur: number, hauteur: number): boolean {
  const n = largeur * hauteur;
  if (n === 0) return false;
  const noir = new Uint8Array(n);
  let fonces = 0;
  let moyens = 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const g = pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114;
    noir[i] = g < 140 ? 1 : 0;
    if (g < 60) fonces++;
    else if (g < 200) moyens++;
  }
  // Noir et blanc francs : les gris ne sont que le bord adouci des traits.
  if (!fonces || moyens > 0.6 * fonces) return false;
  // Épaisseur des traits : longueur médiane des suites de pixels noirs sur une ligne sur trois.
  const compte = new Uint32Array(64);
  let total = 0;
  for (let y = 0; y < hauteur; y += 3) {
    let suite = 0;
    for (let x = 0; x <= largeur; x++) {
      if (x < largeur && noir[y * largeur + x]) suite++;
      else if (suite) {
        if (suite >= 2) {
          compte[Math.min(63, suite)]++;
          total++;
        }
        suite = 0;
      }
    }
  }
  if (total < 500) return false;
  let cumul = 0;
  let mediane = 0;
  for (let l = 0; l < 64; l++) {
    cumul += compte[l];
    if (cumul >= total / 2) {
      mediane = l;
      break;
    }
  }
  if (mediane < 4.5 * (largeur / 1700)) return false;
  // Un pixel noir reste noir si ses quatre voisins le sont aussi.
  for (let y = 0; y < hauteur; y++) {
    for (let x = 0; x < largeur; x++) {
      const i = y * largeur + x;
      if (!noir[i]) continue;
      const bord =
        (x > 0 && !noir[i - 1]) || (x < largeur - 1 && !noir[i + 1]) || (y > 0 && !noir[i - largeur]) || (y < hauteur - 1 && !noir[i + largeur]);
      if (bord) {
        const p = 4 * i;
        pixels[p] = pixels[p + 1] = pixels[p + 2] = 255;
      }
    }
  }
  return true;
}
