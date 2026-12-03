// Tests de lib/nettoyage-image.ts : node --test scripts/test-nettoyage-image.mjs
// Une page fictive de 1 700 × 1 000 pixels : des « lettres » (rectangles noirs), des points.
import { test } from "node:test";
import assert from "node:assert/strict";
import { affinerTraits, effacerFilets, retirerPoussieres } from "../lib/nettoyage-image.ts";

const L = 1700;
const H = 1000;

function page() {
  const p = new Uint8ClampedArray(L * H * 4).fill(255);
  return p;
}
function peindre(p, x0, y0, l, h, gris = 0) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + l; x++) {
      const i = 4 * (y * L + x);
      p[i] = p[i + 1] = p[i + 2] = gris;
    }
}
const noir = (p, x, y) => p[4 * (y * L + x)] < 140;

/** Une ligne de texte : des lettres de 14 × 20 pixels, traits de 3 pixels, espacées de 4 pixels. */
function ligneDeTexte(p, x, y, lettres) {
  for (let k = 0; k < lettres; k++) {
    peindre(p, x + k * 18, y, 3, 20);
    peindre(p, x + k * 18 + 11, y, 3, 20);
    peindre(p, x + k * 18, y + 17, 14, 3);
  }
}

/** Points de photocopie, répartis au hasard (graine fixe). */
function moucheter(p, n) {
  let g = 7;
  const hasard = () => ((g = (g * 48271) % 2147483647) / 2147483647);
  for (let k = 0; k < n; k++) peindre(p, Math.floor(hasard() * (L - 4)), Math.floor(hasard() * (H - 4)), 3, 3);
}

test("un scan propre n'est pas modifié, même avec quelques points et un « : » isolé", () => {
  const p = page();
  ligneDeTexte(p, 100, 100, 20);
  peindre(p, 500, 104, 3, 3); // « : » posé après un blanc
  peindre(p, 500, 114, 3, 3);
  moucheter(p, 50);
  const avant = p.slice();
  assert.equal(retirerPoussieres(p, L, H), 0);
  assert.deepEqual(p, avant);
});

test("une page mouchetée est nettoyée ; les points près des lettres et le « : » d'« Objet : » restent", () => {
  const p = page();
  for (let l = 0; l < 20; l++) ligneDeTexte(p, 100, 60 + l * 45, 60);
  peindre(p, 100 + 60 * 18 + 2, 60 + 17, 3, 3); // point final, collé à la dernière lettre
  peindre(p, 1220, 64, 3, 3); // « : » à 30 pixels du mot
  peindre(p, 1220, 74, 3, 3);
  moucheter(p, 3000);
  const effaces = retirerPoussieres(p, L, H);
  assert.ok(effaces > 1000, `${effaces} points effacés`);
  assert.ok(noir(p, 100 + 60 * 18 + 3, 60 + 18), "point final gardé");
  assert.ok(noir(p, 1221, 65) && noir(p, 1221, 75), "« : » gardé");
  // Les lettres sont intactes.
  assert.ok(noir(p, 101, 65) && noir(p, 112, 65) && noir(p, 105, 78));
});

test("une encre pâle (gris) n'est jamais prise pour des points", () => {
  const p = page();
  for (let l = 0; l < 20; l++) ligneDeTexte(p, 100, 60 + l * 45, 60);
  let g = 3;
  const hasard = () => ((g = (g * 48271) % 2147483647) / 2147483647);
  for (let k = 0; k < 3000; k++) peindre(p, Math.floor(hasard() * (L - 4)), Math.floor(hasard() * (H - 4)), 3, 3, 120);
  assert.equal(retirerPoussieres(p, L, H), 0);
});

test("des traits épais en noir et blanc francs sont amincis ; des traits normaux non", () => {
  const epais = page();
  for (let l = 0; l < 20; l++)
    for (let k = 0; k < 60; k++) {
      peindre(epais, 100 + k * 22, 60 + l * 45, 6, 24);
      peindre(epais, 100 + k * 22 + 12, 60 + l * 45, 6, 24);
    }
  assert.equal(affinerTraits(epais, L, H), true);
  assert.ok(!noir(epais, 100, 70) && noir(epais, 102, 70), "un pixel retiré de chaque côté");

  const normal = page();
  for (let l = 0; l < 20; l++) ligneDeTexte(normal, 100, 60 + l * 45, 60);
  assert.equal(affinerTraits(normal, L, H), false);
});

test("une photo floue (traits épais mais gris sur les bords) n'est pas amincie", () => {
  const p = page();
  for (let l = 0; l < 20; l++)
    for (let k = 0; k < 60; k++) {
      peindre(p, 100 + k * 22, 60 + l * 45, 8, 24, 150);
      peindre(p, 101 + k * 22, 60 + l * 45, 6, 24, 100);
      peindre(p, 102 + k * 22, 60 + l * 45, 4, 24, 30);
    }
  assert.equal(affinerTraits(p, L, H), false);
});

/** Un trait d'un pixel, un peu penché (pente en pixels par pixel), gris comme sur un scan. */
function traitPenche(p, x0, y0, longueur, pente, vertical = false, gris = 90) {
  for (let k = 0; k < longueur; k++) {
    const x = vertical ? Math.round(x0 + k * pente) : x0 + k;
    const y = vertical ? y0 + k : Math.round(y0 + k * pente);
    peindre(p, x, y, 1, 1, gris);
  }
}

test("filets : la grille d'un tableau, même penchée, est effacée ; le texte des cellules reste", () => {
  const p = page();
  const pente = 0.012; // un scan penché d'environ 0,7°
  for (const y of [300, 360, 420, 480]) traitPenche(p, 200, y, 1200, pente);
  for (const x of [200, 600, 1000, 1400]) traitPenche(p, x, 300 + Math.round((x - 200) * pente), 180, -pente, true);
  ligneDeTexte(p, 220, 330, 6);
  assert.ok(effacerFilets(p, L, H) >= 7);
  assert.equal(noir(p, 700, 300 + Math.round(500 * pente)), false, "filet horizontal effacé");
  assert.equal(noir(p, 600, 390), false, "filet vertical effacé");
  assert.equal(noir(p, 220, 335), true, "lettre gardée");
});

test("filets : un cadre seul, un blanc à remplir ou un trait de pied de page ne sont pas touchés", () => {
  const p = page();
  // Cadre (deux traits de chaque sens), blanc « ______ », trait au-dessus du pied de page.
  for (const y of [100, 220]) peindre(p, 300, y, 400, 2);
  for (const x of [300, 698]) peindre(p, x, 100, 2, 122);
  peindre(p, 900, 150, 300, 2);
  peindre(p, 100, 900, 1500, 2);
  assert.equal(effacerFilets(p, L, H), 0);
  assert.equal(noir(p, 400, 100), true);
});

test("filets : le papier grisé par l'ombre d'une photo n'est pas pris pour des traits", () => {
  const p = page();
  // Ombre : le papier plus sombre vers la gauche, du texte dessus.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < L; x++) {
      const i = 4 * (y * L + x);
      p[i] = p[i + 1] = p[i + 2] = Math.round(185 + (70 * x) / L);
    }
  for (let k = 0; k < 12; k++) ligneDeTexte(p, 100, 100 + k * 60, 60);
  assert.equal(effacerFilets(p, L, H), 0);
  // La même ombre, avec un tableau : la grille est effacée.
  for (const y of [850, 900, 950]) peindre(p, 200, y, 1200, 2, 60);
  for (const x of [200, 800, 1400]) peindre(p, x, 850, 2, 102, 60);
  assert.ok(effacerFilets(p, L, H) >= 6);
});
