/**
 * Les tableaux d'une page de PDF qui a un vrai texte (PDF tiré de Word) : la couche de texte donne chaque
 * morceau de texte et sa position, mais pas les colonnes ; lu à la suite, un tableau devient une suite de
 * lignes sans structure. Les morceaux sont rangés en lignes et colonnes d'après leur position
 * (lib/tableaux-position.ts) et le tableau est écrit en lignes « | cellule | cellule | ».
 *
 * Une page sans tableau donne exactement le texte d'avant. Sans dépendance : utilisé par le serveur
 * (lib/extract.ts) et par la page (components/ocr.ts).
 */
import { ecrireTableau } from "./tableaux";
import { lignesDeLaPage, trouverTableaux, zoneDuCorps, type MotPose } from "./tableaux-position";

/** Un morceau de la couche de texte (pdf.js, getTextContent). */
export type ItemPdf = { str?: string; transform?: number[]; width?: number; height?: number; hasEOL?: boolean };

const mediane = (v: number[]) => {
  if (!v.length) return 0;
  const t = [...v].sort((a, b) => a - b);
  return t[Math.floor(t.length / 2)];
};

/**
 * La page a-t-elle des filets de tableau ? D'après ses tracés (pdf.js, getOperatorList) : des traits fins,
 * horizontaux et verticaux, ou des cadres. `chemin` : le code de l'opération qui décrit un tracé
 * (OPS.constructPath) ; le dernier argument de chaque tracé est son encombrement [x0, y0, x1, y1].
 */
export function pageAFilets(fnArray: ArrayLike<number>, argsArray: unknown[], chemin: number): boolean {
  let horizontaux = 0;
  let verticaux = 0;
  for (let i = 0; i < fnArray.length; i++) {
    if (fnArray[i] !== chemin) continue;
    const args = argsArray[i] as ArrayLike<unknown> | undefined;
    const boite = args?.[args.length - 1] as ArrayLike<number> | undefined;
    if (!boite || boite.length !== 4) continue;
    const l = Math.abs(Number(boite[2]) - Number(boite[0]));
    const h = Math.abs(Number(boite[3]) - Number(boite[1]));
    if (!Number.isFinite(l) || !Number.isFinite(h)) continue;
    if (l >= 15 && h <= 2.5) horizontaux++;
    else if (h >= 8 && l <= 2.5) verticaux++;
    else if (l >= 15 && h >= 8) {
      // Un cadre (une cellule tracée d'un rectangle) compte pour deux traits de chaque sens.
      horizontaux += 2;
      verticaux += 2;
    }
    if (horizontaux >= 3 && verticaux >= 3) return true;
  }
  return false;
}

/**
 * Le texte de la page, comme pdf.js le donne (chaque morceau, suivi d'un saut de ligne en fin de ligne),
 * avec ses tableaux en lignes et colonnes. `hautPage` : la hauteur de la page (son cadre, view[3]).
 */
export function texteDePagePdf(items: ItemPdf[], hautPage: number, grille: boolean): string {
  const presents = items.filter((i) => i.str != null);
  const morceaux = presents.map((i) => (i.str ?? "") + (i.hasEOL ? "\n" : ""));
  const brut = morceaux.join("");
  try {
    // Les morceaux qui ont du texte, placés sur la page (de haut en bas).
    const mots: { mot: MotPose; index: number }[] = [];
    presents.forEach((it, index) => {
      const t = (it.str ?? "").trim();
      const tr = it.transform;
      if (!t || !tr || tr.length < 6) return;
      const taille = Math.abs(it.height || Math.hypot(tr[2], tr[3]) || 0);
      if (!taille || !Number.isFinite(tr[4]) || !Number.isFinite(tr[5])) return;
      const bas = hautPage - tr[5];
      mots.push({ mot: { texte: t, x0: tr[4], x1: tr[4] + Math.max(0, it.width ?? 0), y0: bas - taille, y1: bas }, index });
    });
    if (mots.length < 4) return brut;
    const lignes = lignesDeLaPage(mots.map((m) => ({ mots: [m.mot] })));
    const h = mediane(mots.map((m) => m.mot.y1 - m.mot.y0));
    const [debut, fin] = zoneDuCorps(lignes);
    const tableaux = trouverTableaux(lignes, h, debut, fin, grille);
    if (!tableaux.length) return brut;

    // Chaque tableau prend la place de ses morceaux dans le texte, s'ils se suivent (un tableau Word est
    // écrit rangée après rangée) ; sinon le texte de la page reste tel quel pour ce tableau.
    const debuts: number[] = [];
    let pos = 0;
    for (const m of morceaux) {
      debuts.push(pos);
      pos += m.length;
    }
    const remplacements: { de: number; a: number; texte: string }[] = [];
    for (const t of tableaux) {
      const indices = new Set(t.lignes.flatMap((l) => lignes[l].origines).map((o) => mots[o].index));
      const premier = Math.min(...indices);
      const dernier = Math.max(...indices);
      let suivis = true;
      for (let k = premier; k <= dernier; k++) if (!indices.has(k) && morceaux[k].trim()) suivis = false;
      if (!suivis) continue;
      remplacements.push({ de: debuts[premier], a: debuts[dernier] + morceaux[dernier].length, texte: `\n\n${ecrireTableau(t.tableau)}\n\n` });
    }
    let texte = brut;
    for (const r of remplacements.sort((a, b) => b.de - a.de)) texte = texte.slice(0, r.de) + r.texte + texte.slice(r.a);
    return texte;
  } catch {
    return brut;
  }
}

/** Les pages réunies, comme unpdf le fait (extractText, mergePages) : espaces réduits, une ligne vide au plus. */
export function reunirPages(pages: string[]): string {
  return pages
    .join("\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}
