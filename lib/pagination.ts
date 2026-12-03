/** Nombres d'éléments par page proposés dans les listes. */
export const TAILLES = [50, 100, 200, 500] as const;

/** Listes dont le nombre d'éléments par page est gardé d'un démarrage à l'autre. */
export const LISTES = ["modeles", "dossiers", "courriers", "recherche-dossiers", "recherche-courriers"] as const;
export type Liste = (typeof LISTES)[number];

/** Numéros de pages à montrer : la première, la dernière, et celles autour de la page affichée. */
export function numeros(page: number, pages: number): (number | "…")[] {
  const vues = new Set([1, 2, pages - 1, pages, page - 2, page - 1, page, page + 1, page + 2]);
  const liste = [...vues].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  const sortie: (number | "…")[] = [];
  for (const [i, p] of liste.entries()) {
    const ecart = i ? p - liste[i - 1] : 1;
    if (ecart === 2) sortie.push(p - 1);
    else if (ecart > 2) sortie.push("…");
    sortie.push(p);
  }
  return sortie;
}
