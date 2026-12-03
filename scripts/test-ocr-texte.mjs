// Tests de lib/ocr-texte.ts : node --test scripts/test-ocr-texte.mjs
// Une page fictive est décrite mot par mot, comme l'OCR la rend : position (en pixels) et sûreté de chaque mot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// lib/ocr-texte.ts importe « ./tableaux » sans extension, comme le veut Next.js : on ajoute « .ts » pour Node.
registerHooks({
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx);
    } catch (e) {
      if (spec.startsWith(".") && !/\.\w+$/.test(spec)) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const { texteMisEnPage } = await import("../lib/ocr-texte.ts");
const { trouverTableaux, lignesDeLaPage } = await import("../lib/tableaux-position.ts");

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

/** Une page fictive avec un tableau de répartition (montants fictifs) entre l'objet et la politesse. */
function pageAvecTableau({ grille = true } = {}) {
  const p = page().slice(0, 11); // en-tête et objet
  p.push(
    ligne(960, [["Monsieur le Directeur,", 214]]),
    ligne(1040, [["J'ai l'honneur de vous notifier la répartition des crédits, arrêtée comme suit :", 196]]),
    ligne(1120, [["Ligne", 220], ["Libellé", 520], ["Montant (FCFA)", 1100]]),
    ligne(1165, [["6221", 220], ["Frais de", 520], ["1500 000", 1100]]),
    ligne(1200, [["mission", 520]]),
    ligne(1245, [["6222", 220], ["Carburant et lubrifiants", 520], ["2 000 000", 1100]]),
    ligne(1290, [["Total", 520], ["3.500 000", 1100]]),
    ligne(1370, [["Je vous prie d'agréer, Monsieur le Directeur, l'assurance de ma considération distinguée.", 196]]),
    ligne(1500, [["LE DIRECTEUR", 1100]]),
  );
  return p;
}

test("un tableau du corps est écrit en lignes et colonnes, montants regroupés, entre deux lignes vides", () => {
  const t = texteMisEnPage(pageAvecTableau(), LARGEUR, HAUTEUR, true);
  assert.match(
    t,
    /suit :\n\n\| Ligne \| Libellé \| Montant \(FCFA\) \|\n\|---\|---\|---\|\n\| 6221 \| Frais de mission \| 1 500 000 \|\n\| 6222 \| Carburant et lubrifiants \| 2 000 000 \|\n\|  \| Total \| 3 500 000 \|\n\nJe vous prie/,
  );
  // L'en-tête reste rendu comme avant.
  assert.match(t, /^MINISTERE DES FINANCES$/m);
  assert.match(t, /^Objet : Votre décision de modification budgétaire$/m);
});

test("un tableau de nombres est reconnu même sans filets", () => {
  const t = texteMisEnPage(pageAvecTableau(), LARGEUR, HAUTEUR, false);
  assert.match(t, /^\| 6222 \| Carburant et lubrifiants \| 2 000 000 \|$/m);
});

test("un courrier sans tableau est rendu comme avant, filets ou non", () => {
  assert.equal(texteMisEnPage(page(), LARGEUR, HAUTEUR, true), texteMisEnPage(page(), LARGEUR, HAUTEUR));
  assert.doesNotMatch(texteMisEnPage(page(), LARGEUR, HAUTEUR, true), /\|/);
});

test("trois signataires côte à côte ne sont pas un tableau sans filets", () => {
  const p = page().slice(0, 11);
  p.push(
    ligne(960, [["Monsieur le Directeur,", 214]]),
    ligne(1040, [["Les signataires ci-dessous ont arrêté ce qui suit.", 196]]),
    ligne(1200, [["LE DIRECTEUR", 200], ["LE CONTROLEUR", 700], ["LE MINISTRE", 1200]]),
    ligne(1400, [["Jean Fictif", 200], ["Paul Exemple", 700], ["Marc Essai", 1200]]),
  );
  assert.doesNotMatch(texteMisEnPage(p, LARGEUR, HAUTEUR, false), /\|/);
});

test("positions : colonnes d'après les couloirs, suite d'une cellule, cellule mal lue rattachée", () => {
  const mot = (texte, x0, y, confiance = 95) => ({ texte, x0, x1: x0 + texte.length * 15, y0: y, y1: y + H, confiance });
  const l = (y, ...mots) => ({ mots: mots.map(([t, x, c]) => mot(t, x, y, c)) });
  const lignes = lignesDeLaPage([
    l(100, ["N°", 100], ["Imputation", 250], ["Libellé", 500], ["Montant", 1000]),
    l(150, ["1", 100], ["6221", 250], ["Frais de mission", 500], ["12 500 000", 1000]),
    l(185, ["à l'intérieur", 500]),
    // La première ligne du libellé est illisible : seule sa suite est lue.
    l(230, ["2", 100], ["6235", 250], ["4000000", 1000]),
    l(265, ["réparation", 500]),
    l(310, ["3", 100], ["6052", 250], ["Fournitures", 500], ["3 750 000", 1000]),
  ]);
  const [t] = trouverTableaux(lignes, H, 0, lignes.length, false);
  assert.deepEqual(t.tableau.lignes, [
    ["N°", "Imputation", "Libellé", "Montant"],
    ["1", "6221", "Frais de mission à l'intérieur", "12 500 000"],
    ["2", "6235", "réparation", "4 000 000"],
    ["3", "6052", "Fournitures", "3 750 000"],
  ]);
  assert.equal(t.tableau.entete, true);
});

test("positions : un code collé n'est pas regroupé, une variation signée l'est", () => {
  const mot = (texte, x0, y) => ({ texte, x0, x1: x0 + texte.length * 15, y0: y, y1: y + H });
  const l = (y, ...mots) => ({ mots: mots.map(([t, x]) => mot(t, x, y)) });
  const lignes = lignesDeLaPage([
    l(100, ["Compte", 100], ["Initial", 600], ["Virement", 1000]),
    l(150, ["622100", 100], ["12 500 000", 600], ["-2000000", 1000]),
    l(200, ["623500", 100], ["4 000 000", 600], ["+2000000", 1000]),
  ]);
  const [t] = trouverTableaux(lignes, H);
  assert.deepEqual(t.tableau.lignes.slice(1), [
    ["622100", "12 500 000", "-2 000 000"],
    ["623500", "4 000 000", "+2 000 000"],
  ]);
});

test("positions : un numéro de téléphone n'est pas regroupé comme un montant", () => {
  const mot = (texte, x0, y) => ({ texte, x0, x1: x0 + texte.length * 15, y0: y, y1: y + H });
  const l = (y, ...mots) => ({ mots: mots.map(([t, x]) => mot(t, x, y)) });
  const lignes = lignesDeLaPage([
    l(100, ["Service", 100], ["Poste", 600], ["Téléphone", 1000]),
    l(150, ["Courrier", 100], ["1204", 600], ["27 20 30 52 75", 1000]),
    l(200, ["Budget", 100], ["1210", 600], ["27 20 30 52 76", 1000]),
  ]);
  const [t] = trouverTableaux(lignes, H);
  assert.equal(t.tableau.lignes[1][2], "27 20 30 52 75");
});
