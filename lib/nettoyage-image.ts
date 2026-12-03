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

/** Un trait presque droit : des morceaux de lignes de pixels mis bout à bout (un scan est souvent un peu penché). */
type Trait = { a0: number; a1: number; b0: number; b1: number; morceaux: number[][] };

/**
 * Les traits longs de l'image dans un sens : `long` est la longueur de l'image dans ce sens, `large` l'autre.
 * `pixel(a, b)` dit si le pixel au rang a (le long du trait) et b (en travers) est sombre.
 */
function traits(pixel: (a: number, b: number) => boolean, long: number, large: number, minMorceau: number, minTrait: number): Trait[] {
  // Morceaux : suites de pixels sombres sur une même ligne (un ou deux pixels clairs tolérés).
  const parB: number[][][] = [];
  for (let b = 0; b < large; b++) {
    const ms: number[][] = [];
    let debut = -1;
    let dernier = -1;
    for (let a = 0; a <= long; a++) {
      if (a < long && pixel(a, b)) {
        if (debut < 0) debut = a;
        dernier = a;
      } else if (debut >= 0 && a - dernier > 2) {
        if (dernier - debut + 1 >= minMorceau) ms.push([b, debut, dernier]);
        debut = -1;
      }
    }
    parB.push(ms);
  }
  // Chaînes : un morceau prolonge un trait s'il le touche, le chevauche ou le suit après un petit manque
  // (un filet mal imprimé), à deux lignes près (un filet penché passe d'une ligne de pixels à la suivante ;
  // un filet épais en couvre plusieurs).
  const ouverts: Trait[] = [];
  const finis: Trait[] = [];
  for (let b = 0; b < large; b++) {
    for (const m of parB[b]) {
      const t = ouverts.find((o) => b - o.b1 <= 2 && m[1] <= o.a1 + 12 && m[2] >= o.a0 - 12);
      if (t) {
        t.a0 = Math.min(t.a0, m[1]);
        t.a1 = Math.max(t.a1, m[2]);
        t.b0 = Math.min(t.b0, b);
        t.b1 = Math.max(t.b1, b);
        t.morceaux.push(m);
      } else ouverts.push({ a0: m[1], a1: m[2], b0: b, b1: b, morceaux: [m] });
    }
    // Un trait qui n'avance plus depuis trois lignes est fini.
    for (let k = ouverts.length - 1; k >= 0; k--) {
      if (b - ouverts[k].b1 > 3) finis.push(...ouverts.splice(k, 1));
    }
  }
  finis.push(...ouverts);
  // Un trait long, presque droit, et fin : une bande pleine (drapeau, logo) n'est pas un filet.
  return finis.filter((t) => {
    const longueur = t.a1 - t.a0 + 1;
    const epaisseur = t.morceaux.reduce((s, m) => s + m[2] - m[1] + 1, 0) / longueur;
    return longueur >= minTrait && t.b1 - t.b0 <= 0.08 * longueur + 4 && epaisseur <= 8;
  });
}

/**
 * Efface les filets d'un tableau (bordures horizontales et verticales qui se croisent), pour que l'OCR lise
 * les cellules : collé à un filet, le texte d'une cellule est souvent lu de travers ou pas du tout.
 *
 * Un trait n'est effacé que s'il fait partie d'une grille : un trait horizontal long qui croise au moins deux
 * traits verticaux longs, et réciproquement. Les blancs à remplir (« N° ______/MFB »), le trait au-dessus
 * du pied de page et les lettres ne sont pas touchés. Renvoie le nombre de traits effacés.
 */
export function effacerFilets(pixels: Uint8ClampedArray, largeur: number, hauteur: number): number {
  const n = largeur * hauteur;
  if (n === 0) return 0;
  // Le sombre de chaque pixel par rapport au papier autour de lui (0 : comme le papier) : sur une photo,
  // l'ombre grise le papier, qui ne doit pas passer pour un trait.
  const gris = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) gris[i] = Math.round(pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114);
  const BLOC = 32;
  const bl = Math.ceil(largeur / BLOC);
  const bh = Math.ceil(hauteur / BLOC);
  const papier = new Uint8Array(bl * bh);
  for (let y = 0; y < hauteur; y++) {
    const ligne = (y / BLOC) | 0;
    for (let x = 0; x < largeur; x++) {
      const k = ligne * bl + ((x / BLOC) | 0);
      const g = gris[y * largeur + x];
      if (g > papier[k]) papier[k] = g;
    }
  }
  const sombre = new Uint8Array(n);
  for (let y = 0; y < hauteur; y++) {
    const ligne = (y / BLOC) | 0;
    for (let x = 0; x < largeur; x++) {
      const i = y * largeur + x;
      const d = papier[ligne * bl + ((x / BLOC) | 0)] - gris[i];
      sombre[i] = d > 0 ? d : 0;
    }
  }
  // Un filet fin et penché se partage entre deux lignes de pixels, aucune assez sombre à elle seule : on
  // compte aussi le sombre de deux pixels voisins (en travers du filet).
  const SEUIL = 95;
  const morceau = Math.max(18, Math.round(0.012 * Math.max(largeur, hauteur)));
  const horiz = traits(
    (x, y) => {
      const i = y * largeur + x;
      return sombre[i] > SEUIL || (y + 1 < hauteur && sombre[i] + sombre[i + largeur] > SEUIL + 15);
    },
    largeur,
    hauteur,
    morceau,
    Math.max(60, Math.round(0.06 * largeur)),
  );
  const vert = traits(
    (y, x) => {
      const i = y * largeur + x;
      return sombre[i] > SEUIL || (x + 1 < largeur && sombre[i] + sombre[i + 1] > SEUIL + 15);
    },
    hauteur,
    largeur,
    morceau,
    Math.max(45, Math.round(0.03 * hauteur)),
  );
  if (!horiz.length || !vert.length) return 0;

  // Croisements : un trait vertical qui passe (à 4 pixels près) par un trait horizontal. Les traits
  // parallèles d'un même filet épais ne comptent qu'une fois. Un cadre seul (deux traits de chaque sens)
  // n'est pas un tableau : une grille a trois filets horizontaux au moins (deux rangées).
  const marge = 4;
  const croise = (h: Trait, v: Trait) => {
    const x = (v.b0 + v.b1) / 2;
    if (x < h.a0 - marge || x > h.a1 + marge) return false;
    // La hauteur du filet horizontal à cet endroit (il peut être un peu penché).
    const proche = h.morceaux.reduce((a, m) => (Math.max(m[1] - x, x - m[2], 0) < Math.max(a[1] - x, x - a[2], 0) ? m : a));
    return proche[0] >= v.a0 - marge && proche[0] <= v.a1 + marge;
  };
  const distincts = (valeurs: number[]) => valeurs.sort((a, b) => a - b).filter((x, i, t) => i === 0 || x - t[i - 1] > 6).length;
  const candidatsH = horiz.filter((h) => distincts(vert.filter((v) => croise(h, v)).map((v) => v.b0)) >= 2);
  const candidatsV = vert.filter((v) => distincts(candidatsH.filter((h) => croise(h, v)).map((h) => h.b0)) >= 2);
  // Les grilles : traits reliés par leurs croisements.
  const grilleH: Trait[] = [];
  const grilleV: Trait[] = [];
  const vusH = new Set<Trait>();
  const vusV = new Set<Trait>();
  for (const depart of candidatsH) {
    if (vusH.has(depart)) continue;
    const hs: Trait[] = [];
    const vs: Trait[] = [];
    const pile: Trait[] = [depart];
    vusH.add(depart);
    while (pile.length) {
      const h = pile.pop()!;
      hs.push(h);
      for (const v of candidatsV) {
        if (vusV.has(v) || !croise(h, v)) continue;
        vusV.add(v);
        vs.push(v);
        for (const h2 of candidatsH) {
          if (!vusH.has(h2) && croise(h2, v)) {
            vusH.add(h2);
            pile.push(h2);
          }
        }
      }
    }
    if (distincts(hs.map((h) => h.b0)) >= 3 && distincts(vs.map((v) => v.b0)) >= 2) {
      grilleH.push(...hs);
      grilleV.push(...vs);
    }
  }
  if (!grilleH.length || !grilleV.length) return 0;

  // Les pixels des filets, pour les distinguer des lettres qui les touchent.
  const filet = new Uint8Array(n);
  for (const t of grilleH) for (const [y, x0, x1] of t.morceaux) filet.fill(1, y * largeur + x0, y * largeur + x1 + 1);
  for (const t of grilleV) for (const [x, y0, y1] of t.morceaux) for (let y = y0; y <= y1; y++) filet[y * largeur + x] = 1;
  const fonce = (x: number, y: number) => x >= 0 && y >= 0 && x < largeur && y < hauteur && sombre[y * largeur + x] > SEUIL + 30;
  /**
   * Une lettre traverse ou touche le filet en (x, y) : au-delà des pixels du filet (quatre au plus), le
   * pixel suivant et son voisin sont sombres. `dx`, `dy` : la direction où regarder (en travers du filet).
   */
  const lettre = (x: number, y: number, dx: number, dy: number) => {
    let k = 1;
    while (k <= 4 && filet[(y + k * dy) * largeur + x + k * dx] && y + k * dy >= 0 && y + k * dy < hauteur) k++;
    if (k > 4) return false;
    return fonce(x + k * dx, y + k * dy) && fonce(x + (k + 1) * dx, y + (k + 1) * dy);
  };
  const blanc = (i: number) => {
    const p = i * 4;
    pixels[p] = pixels[p + 1] = pixels[p + 2] = 255;
  };
  // Le filet et le pixel de part et d'autre (le flou du scan l'élargit), sauf là où une lettre le traverse
  // ou le touche (la barre d'un « t », le jambage d'un « p ») : la lettre garde son trait, deux pixels de
  // part et d'autre compris.
  for (const t of grilleH) {
    for (const [y, x0, x1] of t.morceaux) {
      const garde = new Uint8Array(x1 - x0 + 1);
      for (let x = x0; x <= x1; x++) {
        if (lettre(x, y, 0, -1) || lettre(x, y, 0, 1)) for (let k = Math.max(x0, x - 2); k <= Math.min(x1, x + 2); k++) garde[k - x0] = 1;
      }
      for (let x = x0; x <= x1; x++) {
        if (garde[x - x0]) continue;
        for (let dy = -1; dy <= 1; dy++) if (y + dy >= 0 && y + dy < hauteur) blanc((y + dy) * largeur + x);
      }
    }
  }
  for (const t of grilleV) {
    for (const [x, y0, y1] of t.morceaux) {
      const garde = new Uint8Array(y1 - y0 + 1);
      for (let y = y0; y <= y1; y++) {
        if (lettre(x, y, -1, 0) || lettre(x, y, 1, 0)) for (let k = Math.max(y0, y - 2); k <= Math.min(y1, y + 2); k++) garde[k - y0] = 1;
      }
      for (let y = y0; y <= y1; y++) {
        if (garde[y - y0]) continue;
        for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < largeur) blanc(y * largeur + x + dx);
      }
    }
  }
  return grilleH.length + grilleV.length;
}
