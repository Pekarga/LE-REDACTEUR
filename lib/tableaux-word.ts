/**
 * Les tableaux d'un document Word ou LibreOffice, lus en lignes et colonnes.
 *
 * Un courrier Word se sert souvent de tableaux sans bordure pour sa mise en page (en-tête sur deux colonnes,
 * bloc de signature) : ceux-là restent lus comme avant, cellule après cellule. Seul un tableau à bordures,
 * de deux lignes et deux colonnes au moins, est un vrai tableau du courrier.
 */
import { ecrireTableau, celluleNumerique, type Tableau } from "./tableaux";

/** Début de chaque balise <w:tbl>, dans l'ordre du document (tableaux imbriqués compris). */
function debutsTableaux(xml: string): number[] {
  return [...xml.matchAll(/<w:tbl[\s>]/g)].map((m) => m.index ?? 0);
}

/** La fin du tableau qui commence en `debut` (balise fermante correspondante). */
function finTableau(xml: string, debut: number): number {
  const re = /<w:tbl[\s>]|<\/w:tbl>/g;
  re.lastIndex = debut + 1;
  let profondeur = 1;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    profondeur += m[0].startsWith("</") ? -1 : 1;
    if (profondeur === 0) return m.index;
  }
  return xml.length;
}

/** Une bordure visible parmi celles décrites (« w:val » autre que « nil » ou « none »). */
function bordureVisible(bloc: string | undefined): boolean {
  if (!bloc) return false;
  return [...bloc.matchAll(/<w:(?:top|left|bottom|right|start|end|insideH|insideV)\b[^>]*w:val="([^"]+)"/g)].some(
    (m) => !["nil", "none"].includes(m[1]),
  );
}

/** Le style de tableau a-t-il des bordures (en suivant « basé sur ») ? */
function styleABordures(styles: string, id: string, profondeur = 0): boolean {
  if (!id || profondeur > 3) return false;
  const style = styles.match(new RegExp(`<w:style\\b[^>]*w:styleId="${id.replace(/[^\w-]/g, "")}"[^>]*>([\\s\\S]*?)</w:style>`))?.[1];
  if (!style) return /grid|grille/i.test(id);
  if (bordureVisible(style.match(/<w:tblBorders>([\s\S]*?)<\/w:tblBorders>/)?.[1])) return true;
  return styleABordures(styles, style.match(/<w:basedOn w:val="([^"]+)"/)?.[1] ?? "", profondeur + 1);
}

/** Pour chaque tableau du document, dans l'ordre : a-t-il des bordures visibles ? */
export function tableauxABordures(document: string, styles: string): boolean[] {
  return debutsTableaux(document).map((debut) => {
    const fin = finTableau(document, debut);
    const tableau = document.slice(debut, fin);
    // Les propriétés du tableau lui-même, avant sa première ligne.
    const debutLigne = tableau.search(/<w:tr[\s>/]/);
    const proprietes = debutLigne >= 0 ? tableau.slice(0, debutLigne) : tableau;
    const bordures = proprietes.match(/<w:tblBorders>([\s\S]*?)<\/w:tblBorders>/)?.[1];
    if (bordures !== undefined) return bordureVisible(bordures);
    const style = proprietes.match(/<w:tblStyle w:val="([^"]+)"/)?.[1] ?? "";
    if (styleABordures(styles, style)) return true;
    // Bordures posées cellule par cellule.
    const cellules = [...tableau.matchAll(/<w:tcBorders>([\s\S]*?)<\/w:tcBorders>/g)];
    return cellules.length > 0 && cellules.filter((c) => bordureVisible(c[1])).length * 2 >= cellules.length;
  });
}

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decoder(t: string): string {
  return t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITES[e] ?? m),
  );
}

/** La première ligne sert d'intitulés si elle n'a aucun nombre et que le tableau en a ailleurs, ou si elle est en <th>. */
function avecIntitules(lignes: string[][], th: boolean): boolean {
  if (th) return true;
  if (lignes.length < 2) return false;
  return lignes[0].every((c) => !celluleNumerique(c)) && lignes[0].some((c) => c.trim());
}

export function enTableau(lignes: string[][], th = false): Tableau {
  const n = Math.max(...lignes.map((r) => r.length));
  const pleines = lignes.map((r) => [...r, ...Array(n - r.length).fill("")]);
  return { lignes: pleines, entete: avecIntitules(pleines, th), alignements: Array(n).fill("g") };
}

/** Un vrai tableau : deux lignes et deux colonnes au moins, des cellules courtes (pas un bloc de mise en page). */
export function tableauDeDonnees(lignes: string[][], cellulesLongues = 0): boolean {
  const pleines = lignes.filter((r) => r.some((c) => c.trim()));
  const n = Math.max(0, ...pleines.map((r) => r.filter((c) => c.trim()).length));
  return pleines.length >= 2 && n >= 2 && cellulesLongues * 4 <= pleines.length * n;
}

type Cellule = { blocs: string[]; colspan: number };
type TableEnCours = { index: number; lignes: Cellule[][]; th: boolean };

/**
 * Le HTML de mammoth en texte : un paragraphe par bloc, séparés par une ligne vide, comme la lecture brute ;
 * un tableau à bordures (selon `bordures`, dans l'ordre des tableaux) devient un tableau en lignes et
 * colonnes, les autres sont lus cellule après cellule.
 */
export function htmlVersTexte(html: string, bordures: boolean[]): string {
  const sortie: string[] = [];
  const tables: TableEnCours[] = [];
  let compteur = 0;
  let enLigne = "";
  const cellule = (): Cellule | undefined => {
    const t = tables[tables.length - 1];
    const l = t?.lignes[t.lignes.length - 1];
    return l?.[l.length - 1];
  };
  const pousser = (bloc: string) => {
    const c = cellule();
    if (c) c.blocs.push(bloc);
    else sortie.push(bloc);
  };
  const finParagraphe = () => {
    const t = enLigne.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
    enLigne = "";
    if (t) pousser(t);
  };
  for (const m of html.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi)) {
    if (m[4] !== undefined) {
      enLigne += decoder(m[4]);
      continue;
    }
    const fermante = m[1] === "/";
    const nom = m[2].toLowerCase();
    if (nom === "br") enLigne += "\n";
    else if (/^(p|h[1-6]|li)$/.test(nom)) finParagraphe();
    else if (nom === "table" && !fermante) {
      finParagraphe();
      tables.push({ index: compteur++, lignes: [], th: false });
    } else if (nom === "tr" && !fermante) tables[tables.length - 1]?.lignes.push([]);
    else if ((nom === "td" || nom === "th") && !fermante) {
      const t = tables[tables.length - 1];
      if (nom === "th" && t && t.lignes.length === 1) t.th = true;
      t?.lignes[t.lignes.length - 1]?.push({ blocs: [], colspan: Math.max(1, Number(m[3].match(/colspan="(\d+)"/)?.[1] ?? 1)) });
    } else if ((nom === "td" || nom === "th") && fermante) finParagraphe();
    else if (nom === "table" && fermante) {
      finParagraphe();
      const t = tables.pop();
      if (!t) continue;
      const lignes = t.lignes.map((r) =>
        r.flatMap((c) => [c.blocs.join(" ").replace(/\s+/g, " ").trim(), ...Array(c.colspan - 1).fill("")]),
      );
      const longues = t.lignes.flat().filter((c) => c.blocs.length > 2 || c.blocs.join(" ").length > 160).length;
      if (bordures[t.index] && tableauDeDonnees(lignes, longues)) pousser(ecrireTableau(enTableau(lignes.filter((r) => r.some((c) => c)), t.th)));
      else for (const c of t.lignes.flat()) for (const b of c.blocs) pousser(b);
    }
  }
  finParagraphe();
  return sortie.join("\n\n");
}

/**
 * Les tableaux d'un document LibreOffice (content.xml) : un tableau de deux lignes et deux colonnes au
 * moins, aux cellules courtes, est écrit en lignes et colonnes ; un tableau de mise en page reste tel quel.
 */
export function tableauxOdt(xml: string): string {
  // Bordures des cellules, dans les styles automatiques du document.
  const borduresStyle = (nom: string): boolean | undefined => {
    const style = xml.match(new RegExp(`<style:style\\b[^>]*style:name="${nom.replace(/[^\w.-]/g, "")}"[^>]*>([\\s\\S]*?)</style:style>`))?.[1];
    if (!style) return undefined;
    return [...style.matchAll(/fo:border(?:-top|-bottom|-left|-right)?="([^"]+)"/g)].some((m) => !/^none$/i.test(m[1].trim()));
  };
  return xml.replace(/<table:table(?=[\s>])[^>]*>([\s\S]*?)<\/table:table>/g, (tout, corps: string) => {
    if (/<table:table(?=[\s>])/.test(corps)) return tout;
    const styles = [...new Set([...corps.matchAll(/<table:table-cell\b[^>]*table:style-name="([^"]+)"/g)].map((m) => m[1]))];
    const connues = styles.map(borduresStyle).filter((b): b is boolean => b !== undefined);
    if (connues.length && !connues.some(Boolean)) return tout;
    const lignes = [...corps.matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/g)].map((r) =>
      [...r[1].matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)].flatMap((c) => {
        const repete = Math.min(20, Number(c[1].match(/table:number-columns-repeated="(\d+)"/)?.[1] ?? 1));
        const texte = decoder(
          (c[2] ?? "")
            .replace(/<\/text:(p|h)>/g, " ")
            .replace(/<[^>]+>/g, "")
            .replace(/\s+/g, " ")
            .trim(),
        );
        return Array(repete).fill(texte);
      }),
    );
    const longues = [...corps.matchAll(/<table:table-cell\b[^>]*>([\s\S]*?)<\/table:table-cell>/g)].filter(
      (c) => (c[1].match(/<text:p\b/g) ?? []).length > 2,
    ).length;
    if (!tableauDeDonnees(lignes, longues)) return tout;
    const t = ecrireTableau(enTableau(lignes.filter((r) => r.some((c) => c))));
    return `<text:p>${t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "</text:p><text:p>")}</text:p>`;
  });
}
