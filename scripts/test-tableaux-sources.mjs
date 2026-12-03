// Tests de la lecture des tableaux dans les fichiers déposés : node --test scripts/test-tableaux-sources.mjs
// Word (HTML de mammoth et bordures du XML), LibreOffice (content.xml), PDF à couche de texte (positions).
// Les données sont fictives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Les modules importent « ./tableaux » sans extension, comme le veut Next.js : on ajoute « .ts » pour Node.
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
const { htmlVersTexte, tableauxABordures, tableauxOdt } = await import("../lib/tableaux-word.ts");
const { pageAFilets, reunirPages, texteDePagePdf } = await import("../lib/tableaux-pdf.ts");

const TABLEAU = "| Ligne | Libellé | Montant |\n|---|---|---|\n| 6221 | Frais de mission | 1 500 000 |\n| 6222 | Carburant | 2 000 000 |";

test("Word : le tableau de mise en page reste lu cellule après cellule, le tableau à bordures en colonnes", () => {
  const html =
    "<table><tr><td><p>MINISTERE DES FINANCES</p></td><td><p>REPUBLIQUE DE COTE D'IVOIRE</p></td></tr></table>" +
    "<p>Objet : Répartition</p><p>Arrêtée comme suit :</p>" +
    "<table><tr><td><p>Ligne</p></td><td><p>Libellé</p></td><td><p>Montant</p></td></tr>" +
    "<tr><td><p>6221</p></td><td><p>Frais de mission</p></td><td><p>1 500 000</p></td></tr>" +
    "<tr><td><p>6222</p></td><td><p>Carburant</p></td><td><p>2 000 000</p></td></tr></table><p>Je vous prie…</p>";
  assert.equal(
    htmlVersTexte(html, [false, true]),
    `MINISTERE DES FINANCES\n\nREPUBLIQUE DE COTE D'IVOIRE\n\nObjet : Répartition\n\nArrêtée comme suit :\n\n${TABLEAU}\n\nJe vous prie…`,
  );
});

test("Word : bordures lues sur le tableau, son style ou ses cellules", () => {
  const doc =
    '<w:tbl><w:tblPr><w:tblBorders><w:top w:val="nil"/><w:left w:val="none"/></w:tblBorders></w:tblPr><w:tr/></w:tbl>' +
    '<w:tbl><w:tblPr><w:tblStyle w:val="Grilledutableau"/></w:tblPr><w:tr/></w:tbl>' +
    '<w:tbl><w:tblPr/><w:tr><w:tc><w:tcPr><w:tcBorders><w:top w:val="single"/></w:tcBorders></w:tcPr></w:tc></w:tr></w:tbl>' +
    "<w:tbl><w:tblPr/><w:tr><w:tc/></w:tr></w:tbl>";
  assert.deepEqual(tableauxABordures(doc, ""), [false, true, true, false]);
});

test("LibreOffice : un tableau à bordures devient des lignes « | … | », un tableau sans bordure reste", () => {
  const cellule = (style, t) => `<table:table-cell table:style-name="${style}"><text:p>${t}</text:p></table:table-cell>`;
  const ligne = (style, ...t) => `<table:table-row>${t.map((x) => cellule(style, x)).join("")}</table:table-row>`;
  const xml =
    '<style:style style:name="Bord"><style:table-cell-properties fo:border="0.5pt solid #000000"/></style:style>' +
    '<style:style style:name="Sans"><style:table-cell-properties fo:border="none"/></style:style>' +
    `<table:table table:name="T1"><table:table-column/>${ligne("Sans", "A gauche", "A droite")}${ligne("Sans", "Suite", "Suite")}</table:table>` +
    `<table:table table:name="T2">${ligne("Bord", "Ligne", "Libellé", "Montant")}${ligne("Bord", "6221", "Frais &amp; mission", "1 500 000")}</table:table>`;
  const out = tableauxOdt(xml);
  assert.match(out, /<table:table table:name="T1">/);
  assert.match(out, /<text:p>\| Ligne \| Libellé \| Montant \|<\/text:p><text:p>\|---\|---\|---\|<\/text:p><text:p>\| 6221 \| Frais &amp; mission \| 1 500 000 \|<\/text:p>/);
});

/** Un morceau de texte d'une page de PDF, comme pdf.js le rend (y : la ligne de base, depuis le bas). */
const item = (str, x, y, hasEOL = false) => ({ str, transform: [11, 0, 0, 11, x, y], width: str.length * 5.5, height: 11, hasEOL });
const fin = (x, y) => ({ str: "", transform: [11, 0, 0, 11, x, y], width: 0, height: 0, hasEOL: true });

function pagePdf() {
  return [
    item("MINISTERE DES FINANCES", 90, 710), fin(90, 696),
    item("REPUBLIQUE DE COTE D'IVOIRE", 306, 710), fin(306, 686),
    item("Objet : Répartition des crédits", 90, 549), fin(90, 524),
    item("J'ai l'honneur de vous notifier la répartition des crédits, arrêtée comme suit :", 90, 500), fin(90, 460),
    item("Ligne", 90, 460), item(" ", 115, 460), item("Libellé", 234, 460), item(" ", 264, 460), item("Montant", 378, 460), fin(90, 447),
    item("6221", 90, 447), item(" ", 110, 447), item("Frais de mission", 234, 447), item(" ", 307, 447), item("1 500 000", 378, 447), fin(90, 434),
    item("6222", 90, 434), item(" ", 110, 434), item("Carburant", 234, 434), item(" ", 307, 434), item("2 000 000", 378, 434), fin(90, 400),
    item("Je vous prie d'agréer, Monsieur le Président, l'assurance de ma considération distinguée.", 90, 400), fin(90, 380),
  ];
}

test("PDF : le tableau d'une page prend la place de ses lignes, le reste du texte est inchangé", () => {
  const texte = reunirPages([texteDePagePdf(pagePdf(), 792, true)]);
  assert.equal(
    texte,
    `MINISTERE DES FINANCES\nREPUBLIQUE DE COTE D'IVOIRE\nObjet : Répartition des crédits\nJ'ai l'honneur de vous notifier la répartition des crédits, arrêtée comme suit :\n\n${TABLEAU.replace("Ligne", "Ligne")}\n\nJe vous prie d'agréer, Monsieur le Président, l'assurance de ma considération distinguée.\n`,
  );
});

test("PDF : une page sans tableau donne exactement le texte de pdf.js", () => {
  const items = pagePdf().filter((i) => !/^(Ligne|Libellé|Montant|6221|6222|Frais de mission|Carburant|1 500 000|2 000 000| )$/.test(i.str));
  const brut = items.map((i) => i.str + (i.hasEOL ? "\n" : "")).join("");
  assert.equal(texteDePagePdf(items, 792, true), brut);
});

test("PDF : filets reconnus d'après les tracés de la page", () => {
  const CHEMIN = 91;
  const trace = (x0, y0, x1, y1) => [CHEMIN, [x0, y0, x1, y1]];
  const page = (...t) => ({ fn: t.map((x) => x[0]), args: t.map((x) => [0, [], x[1]]) });
  const grille = page(trace(90, 400, 500, 400.5), trace(90, 420, 500, 420.5), trace(90, 440, 500, 440.5), trace(90, 400, 90.5, 440), trace(300, 400, 300.5, 440), trace(500, 400, 500.5, 440));
  assert.equal(pageAFilets(grille.fn, grille.args, CHEMIN), true);
  const souligne = page(trace(90, 400, 500, 400.5), trace(0, 0, 612, 792));
  assert.equal(pageAFilets(souligne.fn, souligne.args, CHEMIN), false);
});
