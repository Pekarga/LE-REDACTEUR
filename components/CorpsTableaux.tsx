"use client";
import { useRef, useState } from "react";
import { alignementColonne, assembler, morceaux, tableauVide, type Morceau, type Tableau } from "@/lib/tableaux";

/** Un bloc du corps : du texte (un champ de saisie) ou un tableau. */
type Segment = { type: "texte"; texte: string; virtuel?: boolean } | { type: "tableau"; tableau: Tableau };

/** Le corps en blocs ; un bloc de texte vide avant, entre et après les tableaux, pour pouvoir y écrire. */
function segmentsDe(texte: string): Segment[] {
  const ms = morceaux(texte);
  const out: Segment[] = [];
  ms.forEach((m, i) => {
    if (m.type === "tableau" && (i === 0 || ms[i - 1].type === "tableau")) out.push({ type: "texte", texte: "", virtuel: true });
    out.push(m);
  });
  if (!out.length || out[out.length - 1].type === "tableau") out.push({ type: "texte", texte: "", virtuel: true });
  return out;
}

function texteDe(segs: Segment[]): string {
  return assembler(segs.filter((s) => !(s.type === "texte" && s.virtuel && s.texte === "")) as Morceau[]);
}

const ALIGN = { g: "left", c: "center", d: "right" } as const;

/** Un tableau sur la feuille : cellules modifiables, lignes et colonnes ajoutées ou retirées. */
function TableauFeuille(props: { tableau: Tableau; readOnly: boolean; onChange: (t: Tableau | null) => void }) {
  const t = props.tableau;
  const [focus, setFocus] = useState<[number, number] | null>(null);
  const n = Math.max(1, ...t.lignes.map((r) => r.length));
  const maj = (lignes: string[][], entete = t.entete, alignements = t.alignements) => props.onChange({ lignes, entete, alignements });
  const copie = () => t.lignes.map((r) => Array.from({ length: n }, (_, j) => r[j] ?? ""));
  const [fi, fj] = focus ?? [t.lignes.length - 1, n - 1];
  const minLignes = t.entete ? 1 : 2;
  const minColonnes = t.entete ? 1 : 2;

  const outils: { libelle: string; titre: string; action: () => void; actif?: boolean }[] = [
    {
      libelle: "+ Ligne",
      titre: "Ajouter une ligne sous la ligne choisie",
      action: () => {
        const l = copie();
        l.splice(fi + 1, 0, Array(n).fill(""));
        maj(l);
      },
    },
    {
      libelle: "− Ligne",
      titre: "Retirer la ligne choisie",
      actif: t.lignes.length > minLignes,
      action: () => {
        const l = copie();
        l.splice(fi, 1);
        setFocus(null);
        maj(l);
      },
    },
    {
      libelle: "+ Colonne",
      titre: "Ajouter une colonne à droite de la colonne choisie",
      action: () => {
        const al = [...t.alignements];
        al.splice(fj + 1, 0, "g");
        maj(copie().map((r) => [...r.slice(0, fj + 1), "", ...r.slice(fj + 1)]), t.entete, al);
      },
    },
    {
      libelle: "− Colonne",
      titre: "Retirer la colonne choisie",
      actif: n > minColonnes,
      action: () => {
        const al = [...t.alignements];
        al.splice(fj, 1);
        setFocus(null);
        maj(copie().map((r) => r.filter((_, j) => j !== fj)), t.entete, al);
      },
    },
    {
      libelle: t.entete ? "Sans ligne d'intitulés" : "Ligne d'intitulés",
      titre: "La première ligne en gras, comme intitulés des colonnes",
      actif: t.lignes.length >= 2,
      action: () => maj(copie(), !t.entete),
    },
    { libelle: "Supprimer le tableau", titre: "Retirer ce tableau du courrier", action: () => props.onChange(null) },
  ];

  return (
    <div className="sheet-tableau-bloc">
      <table className="sheet-tableau">
        <tbody>
          {t.lignes.map((r, i) => (
            <tr key={i}>
              {Array.from({ length: n }, (_, j) => {
                const entete = t.entete && i === 0;
                const Cellule = entete ? "th" : "td";
                const c = r[j] ?? "";
                return (
                  <Cellule key={j} style={{ textAlign: entete ? "center" : ALIGN[alignementColonne(t, j)] }}>
                    {props.readOnly ? (
                      c
                    ) : (
                      <textarea
                        className="sheet-cellule"
                        value={c}
                        rows={1}
                        spellCheck
                        lang="fr"
                        aria-label={`Cellule ligne ${i + 1}, colonne ${j + 1}`}
                        onFocus={() => setFocus([i, j])}
                        onKeyDown={(e) => {
                          // Une cellule tient sur une ligne : Entrée passe à la cellule du dessous.
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const dessous = e.currentTarget.closest("tr")?.nextElementSibling?.children[j]?.querySelector("textarea");
                            dessous?.focus();
                          }
                        }}
                        onChange={(e) => {
                          const l = copie();
                          l[i][j] = e.target.value.replace(/\r?\n/g, " ");
                          maj(l);
                        }}
                      />
                    )}
                  </Cellule>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {!props.readOnly && (
        <div className="tableau-outils no-print">
          {outils.map((o) => (
            <button key={o.libelle} type="button" title={o.titre} disabled={o.actif === false} onMouseDown={(e) => e.preventDefault()} onClick={o.action}>
              {o.libelle}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Le corps du document sur la feuille : des paragraphes, et des tableaux en lignes et colonnes. On écrit
 * dans les blocs de texte ; « Insérer un tableau » le place là où se trouve le curseur.
 */
export function CorpsTableaux(props: {
  value: string;
  readOnly: boolean;
  acte?: boolean;
  placeholder: string;
  onChange?: (texte: string) => void;
}) {
  const segs = segmentsDe(props.value);
  const curseur = useRef<{ index: number; pos: number } | null>(null);
  const changer = (k: number, s: Segment | null) => {
    const copie = [...segs];
    if (s) copie[k] = s;
    else copie.splice(k, 1);
    props.onChange?.(texteDe(copie));
  };
  const retenir = (k: number, el: HTMLTextAreaElement) => {
    curseur.current = { index: k, pos: el.selectionStart };
  };

  function inserer() {
    const dernierTexte = segs.map((s, k) => (s.type === "texte" ? k : -1)).filter((k) => k >= 0).pop() ?? 0;
    const k = curseur.current && segs[curseur.current.index]?.type === "texte" ? curseur.current.index : dernierTexte;
    const s = segs[k];
    if (s.type !== "texte") return;
    const pos = curseur.current?.index === k ? curseur.current.pos : s.texte.length;
    const avant = s.texte.slice(0, pos).replace(/\s+$/, "");
    const apres = s.texte.slice(pos).replace(/^\s+/, "");
    const copie: Segment[] = [
      ...segs.slice(0, k),
      { type: "texte", texte: avant ? `${avant}\n` : "", virtuel: !avant },
      { type: "tableau", tableau: tableauVide() },
      { type: "texte", texte: apres ? `\n${apres}` : "", virtuel: !apres },
      ...segs.slice(k + 1),
    ];
    curseur.current = null;
    props.onChange?.(texteDe(copie));
  }

  const seul = segs.length === 1;
  return (
    <div className={`sheet-corps-bloc ${props.acte ? "sheet-acte" : ""}`}>
      {segs.map((s, k) => {
        if (s.type === "tableau") {
          return <TableauFeuille key={k} tableau={s.tableau} readOnly={props.readOnly} onChange={(t) => changer(k, t ? { type: "tableau", tableau: t } : null)} />;
        }
        // En lecture seule, un bloc vide autour d'un tableau n'occupe pas de place.
        if (props.readOnly && !seul && !s.texte.trim()) return null;
        return (
          <textarea
            key={k}
            className={`sheet-field sheet-corps ${props.acte ? "sheet-acte" : ""} ${s.texte ? "" : "is-empty"} ${seul ? "" : "sheet-corps-suite"}`}
            value={s.texte}
            placeholder={props.readOnly ? "" : seul ? props.placeholder : "…"}
            readOnly={props.readOnly}
            spellCheck
            lang="fr"
            rows={1}
            aria-label={k === 0 ? props.placeholder : "Suite du corps du document"}
            onFocus={(e) => retenir(k, e.currentTarget)}
            onSelect={(e) => retenir(k, e.currentTarget)}
            onChange={(e) => changer(k, { type: "texte", texte: e.target.value })}
          />
        );
      })}
      {!props.readOnly && (
        <button type="button" className="sheet-ajout-tableau no-print" onMouseDown={(e) => e.preventDefault()} onClick={inserer} title="Insérer un tableau là où se trouve le curseur">
          + Insérer un tableau
        </button>
      )}
    </div>
  );
}
