/**
 * Les tableaux d'un courrier. Ils restent dans le texte (corps du courrier, texte lu d'une pièce ou d'un
 * modèle) sous une forme simple, lisible telle quelle et que le modèle de rédaction sait recopier :
 * une ligne par rangée, les cellules entre des barres, la ligne des intitulés suivie d'un trait.
 *
 *   | Ligne | Libellé | Montant (FCFA) |
 *   |---|---|---:|
 *   | 6221 | Frais de mission | 1 500 000 |
 *
 * La feuille du courrier les affiche en vrai tableau, l'export Word et l'impression aussi.
 * Sans dépendance : utilisé par la page, le serveur et les tests.
 */

export type Alignement = "g" | "c" | "d";
export type Tableau = { lignes: string[][]; entete: boolean; alignements: Alignement[] };
export type Morceau = { type: "texte"; texte: string } | { type: "tableau"; tableau: Tableau };

const LIGNE_RE = /^\s*\|.*\|\s*$/;
const TRAIT_RE = /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/;
/** « [TABLEAU 2] » : un tableau des pièces que le rédacteur reprend tel quel. */
export const RENVOI_RE = /^\s*\[\s*TABLEAU\s+(\d{1,2})\s*\]\s*$/i;

/** Une ligne de tableau : « | … | … | ». */
export function ligneDeTableau(l: string): boolean {
  return LIGNE_RE.test(l);
}

function cellules(l: string): string[] {
  const t = l.trim().slice(1, -1);
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "\\" && t[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (t[i] === "|") {
      out.push(cur.trim());
      cur = "";
    } else cur += t[i];
  }
  out.push(cur.trim());
  return out;
}

/**
 * Le tableau écrit sur ces lignes, ou null. Deux rangées au moins ; sans trait d'intitulés, toutes les
 * rangées ont le même nombre de cellules (deux ou plus) : une ligne isolée entre deux barres n'en est pas un.
 */
export function lireTableau(lignes: string[]): Tableau | null {
  const ls = lignes.map((l) => l.trim()).filter(Boolean);
  if (ls.length < 2 || !ls.every((l) => LIGNE_RE.test(l))) return null;
  const trait = TRAIT_RE.test(ls[1]) && !TRAIT_RE.test(ls[0]);
  const rangs = ls.filter((l, i) => !(trait && i === 1) && !TRAIT_RE.test(l)).map(cellules);
  if (!rangs.length) return null;
  const n = Math.max(...rangs.map((r) => r.length));
  if (!trait && (rangs.length < 2 || n < 2 || rangs.some((r) => r.length !== n))) return null;
  const alignements: Alignement[] = trait
    ? cellules(ls[1]).map((c) => (/^:-+:$/.test(c) ? "c" : /-:$/.test(c) ? "d" : "g"))
    : [];
  return {
    lignes: rangs.map((r) => [...r, ...Array(n - r.length).fill("")]),
    entete: trait,
    alignements: Array.from({ length: n }, (_, j) => alignements[j] ?? "g"),
  };
}

const echapper = (c: string) => c.replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();

/** Le tableau en texte, une ligne par rangée. */
export function ecrireTableau(t: Tableau): string {
  const n = Math.max(1, ...t.lignes.map((r) => r.length));
  const rang = (r: string[]) => `| ${Array.from({ length: n }, (_, j) => echapper(r[j] ?? "")).join(" | ")} |`;
  const trait = `|${Array.from({ length: n }, (_, j) => (t.alignements[j] === "d" ? "---:" : t.alignements[j] === "c" ? ":---:" : "---")).join("|")}|`;
  const [premier, ...reste] = t.lignes;
  if (!premier) return "";
  // Sans ligne d'intitulés, un trait d'alignement ne peut pas être écrit : la première rangée en tient lieu.
  return (t.entete ? [rang(premier), trait, ...reste.map(rang)] : t.lignes.map(rang)).join("\n");
}

/**
 * Le texte coupé en morceaux : texte courant et tableaux, dans l'ordre. Rassemblés par `assembler`, les
 * morceaux de texte redonnent exactement leurs lignes ; seuls les tableaux sont réécrits proprement.
 */
export function morceaux(texte: string): Morceau[] {
  const lignes = texte.split("\n");
  const out: Morceau[] = [];
  let courant: string[] = [];
  const pousserTexte = () => {
    if (courant.length) out.push({ type: "texte", texte: courant.join("\n") });
    courant = [];
  };
  for (let i = 0; i < lignes.length; ) {
    if (LIGNE_RE.test(lignes[i])) {
      let j = i;
      while (j < lignes.length && LIGNE_RE.test(lignes[j])) j++;
      const tableau = lireTableau(lignes.slice(i, j));
      if (tableau) {
        pousserTexte();
        out.push({ type: "tableau", tableau });
      } else courant.push(...lignes.slice(i, j));
      i = j;
    } else courant.push(lignes[i++]);
  }
  pousserTexte();
  return out;
}

export function assembler(ms: Morceau[]): string {
  return ms.map((m) => (m.type === "texte" ? m.texte : ecrireTableau(m.tableau))).join("\n");
}

/** Vrai si le texte contient au moins un tableau. */
export function contientTableau(texte: string): boolean {
  return morceaux(texte).some((m) => m.type === "tableau");
}

/** Vrai si ce paragraphe est un tableau, et rien d'autre. */
export function estTableau(paragraphe: string): boolean {
  const ms = morceaux(paragraphe.trim());
  return ms.length === 1 && ms[0].type === "tableau";
}

/** Un tableau vide à remplir : une ligne d'intitulés et deux rangées. */
export function tableauVide(colonnes = 3, rangees = 2): Tableau {
  return {
    lignes: Array.from({ length: rangees + 1 }, () => Array(colonnes).fill("")),
    entete: true,
    alignements: Array(colonnes).fill("g"),
  };
}

/** Un montant, un nombre, un pourcentage : aligné à droite. */
export function celluleNumerique(c: string): boolean {
  return /^[-+]?\(?\d[\d\s .,]*\)?\s?(?:%|F(?:\s?CFA)?|FCFA|francs?)?$/i.test(c.trim());
}

/** L'alignement d'une colonne : celui du trait, sinon à droite si la colonne est faite de nombres. */
export function alignementColonne(t: Tableau, j: number): Alignement {
  if (t.alignements[j] && t.alignements[j] !== "g") return t.alignements[j];
  const valeurs = t.lignes.slice(t.entete ? 1 : 0).map((r) => r[j] ?? "").filter((c) => c.trim());
  return valeurs.length && valeurs.filter(celluleNumerique).length * 2 > valeurs.length ? "d" : "g";
}

/** Le texte avec ses tableaux réécrits proprement (après une lecture ou une rédaction). */
export function normaliserTableaux(texte: string): string {
  return assembler(morceaux(texte));
}

/**
 * Les tableaux mis de côté : chacun est remplacé par « [TABLEAU n] » sur une ligne, entre deux lignes
 * vides. Sert à ce qu'un modèle de rédaction les reprenne sans les recopier à la main.
 */
export function extraireTableaux(texte: string, depart = 0): { texte: string; tableaux: string[] } {
  const tableaux: string[] = [];
  const t = morceaux(texte)
    .map((m) => {
      if (m.type === "texte") return m.texte;
      tableaux.push(ecrireTableau(m.tableau));
      return `\n[TABLEAU ${depart + tableaux.length}]\n`;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  return { texte: t, tableaux };
}

/** Remet à leur place les tableaux renvoyés par « [TABLEAU n] » ; un renvoi inconnu est laissé tel quel. */
export function remettreTableaux(texte: string, tableaux: string[]): string {
  return texte
    .split("\n")
    .map((l) => {
      const n = l.match(RENVOI_RE)?.[1];
      return n && tableaux[Number(n) - 1] ? tableaux[Number(n) - 1] : l;
    })
    .join("\n");
}

/** Les tableaux d'un texte, écrits proprement, dans l'ordre. */
export function tableauxDe(texte: string): string[] {
  return morceaux(texte).flatMap((m) => (m.type === "tableau" ? [ecrireTableau(m.tableau)] : []));
}

/** Le contenu d'un tableau sans sa mise en forme, pour comparer deux tableaux. */
export function cleTableau(bloc: string): string {
  const t = lireTableau(bloc.split("\n"));
  return t ? t.lignes.map((r) => r.map((c) => c.replace(/\s+/g, " ").toLowerCase()).join("¦")).join("\n") : "";
}

/** Applique `f` au texte courant seulement : les tableaux ne sont pas touchés. */
export function horsTableaux(texte: string, f: (t: string) => string): string {
  const ms = morceaux(texte);
  if (!ms.some((m) => m.type === "tableau")) return f(texte);
  return assembler(ms.map((m) => (m.type === "texte" ? { ...m, texte: f(m.texte) } : m)));
}

/** Le texte sans ses tableaux (pour relire le style d'un paragraphe). */
export function sansTableaux(texte: string): string {
  return morceaux(texte)
    .map((m) => (m.type === "texte" ? m.texte : ""))
    .join("\n")
    .trim();
}

/**
 * Les tableaux des pièces, numérotés dans l'ordre : chacun est précédé de « [TABLEAU n] » dans le texte
 * donné au modèle de rédaction, qui n'a qu'à écrire ce renvoi pour le reprendre.
 */
export function numeroterTableaux(textes: string[]): { textes: string[]; tableaux: string[] } {
  const tableaux: string[] = [];
  const out = textes.map((texte) =>
    morceaux(texte)
      .map((m) => {
        if (m.type === "texte") return m.texte;
        const bloc = ecrireTableau(m.tableau);
        tableaux.push(bloc);
        return `[TABLEAU ${tableaux.length}]\n${bloc}`;
      })
      .join("\n"),
  );
  return { textes: out, tableaux };
}

const RENVOI_DANS_TEXTE = /\[\s*TABLEAU\s+(\d{1,2})\s*\]/gi;
const enteteDe = (bloc: string) => cleTableau(bloc).split("\n")[0] ?? "";

/**
 * Les tableaux d'un projet rédigé. Un renvoi « [TABLEAU n] » devient le tableau n des pièces, recopié à
 * l'identique. Un tableau que le modèle a recopié lui-même est remplacé par celui de la pièce qui a les
 * mêmes intitulés. Un tableau nouveau est gardé et signalé, pour que l'agent en vérifie les chiffres.
 * Chaque tableau devient un paragraphe à lui seul.
 */
export function reprendreTableaux(corps: string[], sources: string[]): { corps: string[]; remarques: string[] } {
  const remarques: string[] = [];
  const out: string[] = [];
  for (const p of corps) {
    const texte = p.replace(RENVOI_DANS_TEXTE, (tout, n: string) => {
      const t = sources[Number(n) - 1];
      if (t) return `\n${t}\n`;
      remarques.push(`Le projet renvoyait à un tableau des pièces (${tout}) qui n'a pas été trouvé : complétez le tableau à la main.`);
      return "";
    });
    for (const m of morceaux(texte)) {
      if (m.type === "texte") {
        out.push(...m.texte.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean));
        continue;
      }
      const bloc = ecrireTableau(m.tableau);
      const cle = cleTableau(bloc);
      if (sources.some((s) => cleTableau(s) === cle)) {
        out.push(sources.find((s) => cleTableau(s) === cle) as string);
        continue;
      }
      const meme = sources.find((s) => enteteDe(s) === enteteDe(bloc) && lireTableau(s.split("\n"))?.lignes[0].length === m.tableau.lignes[0].length);
      if (meme && m.tableau.entete) {
        out.push(meme);
        remarques.push("Un tableau des pièces, recopié avec des écarts par le modèle, a été remis tel qu'il figure dans la pièce : vérifiez s'il faut l'adapter.");
        continue;
      }
      out.push(bloc);
      remarques.push("Le projet contient un tableau rédigé par le modèle : vérifiez chaque ligne et chaque montant avant signature.");
    }
  }
  return { corps: out, remarques: [...new Set(remarques)] };
}

/**
 * Les tableaux d'un projet mis de côté avant une retouche : le modèle voit « [TABLEAU n] » et ne peut pas
 * les déformer. `restaurer` les remet ; un tableau que le modèle a laissé tomber revient à sa place, sauf si
 * la demande parlait des tableaux.
 */
export function protegerTableaux(corps: string[]): { corps: string[]; restaurer: (apres: string[], demande: string) => string[] } {
  const { texte, tableaux } = extraireTableaux(corps.join("\n\n"));
  const paragraphes = texte.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const places = tableaux.map((_, i) => paragraphes.findIndex((p) => RENVOI_RE.test(p) && Number(p.match(RENVOI_RE)?.[1]) === i + 1));
  return {
    corps: paragraphes,
    restaurer: (apres, demande) => {
      if (!tableaux.length) return apres;
      const resultat = [...apres];
      const vus = new Set<number>();
      for (const p of apres) for (const m of p.matchAll(RENVOI_DANS_TEXTE)) vus.add(Number(m[1]));
      if (!/tableau/i.test(demande)) {
        tableaux.forEach((_, i) => {
          if (!vus.has(i + 1)) resultat.splice(Math.min(places[i], resultat.length), 0, `[TABLEAU ${i + 1}]`);
        });
      }
      return reprendreTableaux(resultat, tableaux).corps;
    },
  };
}
