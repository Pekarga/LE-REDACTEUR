// Tests de lib/ocr-texte.ts : node --test scripts/test-ocr-texte.mjs
// Une page fictive est décrite mot par mot, comme l'OCR la rend : position (en pixels) et sûreté de chaque mot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { texteMisEnPage } from "../lib/ocr-texte.ts";

const LARGEUR = 1700;
const HAUTEUR = 2400;
const H = 26; // hauteur des lettres

/** Une ligne : des mots [texte, x, confiance?] posés à la hauteur y, l'un après l'autre. */
function ligne(y, morceaux, paragraphe = 1) {
  const mots = [];
  for (const [texte, x, confiance = 95] of morceaux) {
    let pos = x;
    for (const m of texte.split(" ")) {
      const l = m.length * 15;
      mots.push({ texte: m, confiance, boite: { x0: pos, y0: y, x1: pos + l, y1: y + H } });
      pos += l + 12;
    }
  }
  return { mots, paragraphe };
}

/** Un courrier sur papier officiel : bande imprimée à gauche, en-tête sur deux colonnes, corps, pied. */
function page() {
  return [
    ligne(40, [["ë", 50, 40], ["MINISTERE DES FINANCES", 240], ["REPUBLIQUE DE COTE D'IVOIRE", 1220]]),
    ligne(80, [["=", 52, 85], ["ET DU BUDGET", 330], ["7", 905, 35], ["Union - Discipline - Travail", 1240]]),
    ligne(160, [["CE SEPT AT VTT", 120, 25]]),
    ligne(230, [["5", 52, 70], ["DIRECTION DU CONTROLE", 240], ["Abidjan, le", 1040]]),
    ligne(275, [["$", 52, 80], ["BUDGETAIRE", 350]]),
    ligne(480, [["ë", 51, 30], ["LE DIRECTEUR", 340], ["A", 1036]]),
    ligne(520, [["ga", 49, 41], ["Monsieur le Directeur du", 1040]]),
    ligne(560, [["Service d'Aide Médicale", 1040]]),
    ligne(610, [["N°", 194], ["___/MFB/DGBF/DCB/bho", 400, 44], ["Urgente (SAMU)", 1040]]),
    ligne(660, [["ABIDJAN", 1043]]),
    ligne(830, [["&", 55, 26], ["Objet : Votre décision de modification budgétaire", 210]]),
    ligne(960, [["©", 50, 46], ["Monsieur le Directeur,", 214]]),
    ligne(1040, [["8", 53, 62], ["Par décision n° 001/2025 du 26 février 2025 vous avez procédé au réaménagement", 196]]),
    ligne(1085, [["des crédits de votre budget 2025.", 196]]),
    ligne(1155, [["Après analyse de cet acte, j'ai l'honneur de vous faire connaître que la nature", 196]]),
    ligne(1200, [["=", 53, 89], ["économique ne peut être utilisée comme une dépense de biens et services.", 196]]),
    ligne(1270, [["Par conséquent, je vous suggère de réviser votre décision pour vous conformer à", 196]]),
    ligne(1315, [["la réglementation en vigueur.", 196]]),
    ligne(1385, [["Veuillez agréer, Monsieur le Directeur, l'expression de ma considération distinguée.", 196]]),
    ligne(2250, [["Plateau - Cité Financière - Tour F - 9” étage", 600]]),
    ligne(2290, [["BPV 20 Abidjan - Tél 27 20 30 52 75", 560]]),
  ];
}

test("les signes de la bande du papier officiel et des armoiries sont retirés", () => {
  const t = texteMisEnPage(page(), LARGEUR, HAUTEUR);
  for (const l of t.split("\n")) assert.doesNotMatch(l, /^[ë=5$&©8]\s|^ga\s/, l);
  assert.doesNotMatch(t, /CE SEPT|BUDGET 7/);
});

test("l'en-tête est rendu colonne par colonne, puis l'objet et le corps", () => {
  const lignes = texteMisEnPage(page(), LARGEUR, HAUTEUR).split("\n").filter(Boolean);
  const i = (debut) => lignes.findIndex((l) => (debut.length > 1 ? l.startsWith(debut) : l === debut));
  assert.ok(i("MINISTERE") < i("LE DIRECTEUR"));
  assert.ok(i("LE DIRECTEUR") < i("REPUBLIQUE"), "colonne de gauche d'abord");
  assert.ok(i("REPUBLIQUE") < i("Abidjan, le") && i("Abidjan, le") < i("A") && i("A") < i("ABIDJAN"));
  assert.ok(i("ABIDJAN") < i("Objet :") && i("Objet :") < i("Monsieur le Directeur,"));
  assert.equal(lignes[i("A") + 1], "Monsieur le Directeur du");
});

test("un numéro tamponné effacé ne sépare pas « N° » de la référence", () => {
  const t = texteMisEnPage(page(), LARGEUR, HAUTEUR);
  assert.match(t, /^N° ___\/MFB\/DGBF\/DCB\/bho$/m);
});

test("les paragraphes sont séparés d'après l'interligne, et le pied de page est mis à part", () => {
  const t = texteMisEnPage(page(), LARGEUR, HAUTEUR);
  assert.match(t, /procédé au réaménagement\ndes crédits de votre budget 2025\.\n\nAprès analyse/);
  assert.match(t, /services\.\n\nPar conséquent/);
  assert.match(t, /en vigueur\.\n\nVeuillez agréer/);
  assert.match(t, /distinguée\.\n\n__________\nPlateau - Cité Financière/);
});

test("« Obiet » mal lu est corrigé, et ferme l'en-tête", () => {
  const p = page();
  p[10] = ligne(830, [["Obiet : Votre demande", 210]]);
  const lignes = texteMisEnPage(p, LARGEUR, HAUTEUR).split("\n");
  assert.ok(lignes.includes("Objet : Votre demande"));
  assert.ok(lignes.indexOf("ABIDJAN") < lignes.indexOf("Objet : Votre demande"));
});
