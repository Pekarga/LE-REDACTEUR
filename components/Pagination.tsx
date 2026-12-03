"use client";
import { useEffect, useRef, useState } from "react";
import { TAILLES, numeros, type Liste } from "@/lib/pagination";

// Les choix sont gardés par le serveur (l'adresse de l'appli de bureau change à chaque démarrage, si bien que la
// mémoire du navigateur serait perdue) ; ils sont lus une fois, puis gardés en mémoire pendant la session.
let memoire: Partial<Record<Liste, number>> | null = null;
// La page affichée de chaque liste, gardée pendant la session : au retour d'un modèle, la liste rouvre à la
// même page.
const pages: Partial<Record<Liste, number>> = {};

/** Rouvre une liste à la page qui contient l'élément de ce rang (1 pour le premier). */
export function pageDuRang(liste: Liste, rang: number): void {
  choixEnregistres().then((m) => {
    pages[liste] = Math.max(1, Math.ceil(rang / (m[liste] ?? TAILLES[0])));
  });
}
let lecture: Promise<Partial<Record<Liste, number>>> | null = null;

function choixEnregistres(): Promise<Partial<Record<Liste, number>>> {
  if (memoire) return Promise.resolve(memoire);
  lecture ??= fetch("/api/preferences")
    .then((r) => (r.ok ? r.json() : { parPage: {} }))
    .then((d: { parPage?: Partial<Record<Liste, number>> }) => (memoire = d.parPage ?? {}))
    .catch(() => (memoire = {}));
  return lecture;
}

/**
 * Page affichée et nombre d'éléments par page d'une liste. parPage vaut null tant que le choix enregistré
 * n'est pas connu : la liste attend, pour ne pas être chargée deux fois.
 */
export function usePagination(liste: Liste) {
  const [parPage, setParPage] = useState<number | null>(memoire ? (memoire[liste] ?? TAILLES[0]) : null);
  const [page, setPageEtat] = useState(pages[liste] ?? 1);
  const setPage = (p: number | ((p: number) => number)) =>
    setPageEtat((avant) => {
      const n = typeof p === "function" ? p(avant) : p;
      pages[liste] = n;
      return n;
    });

  useEffect(() => {
    let actif = true;
    choixEnregistres().then((m) => {
      if (actif) setParPage(m[liste] ?? TAILLES[0]);
    });
    return () => {
      actif = false;
    };
  }, [liste]);

  function changerParPage(n: number) {
    // Le premier élément affiché reste à l'écran.
    if (parPage) setPage((p) => Math.floor(((p - 1) * parPage) / n) + 1);
    setParPage(n);
    memoire = { ...(memoire ?? {}), [liste]: n };
    fetch("/api/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ liste, parPage: n }),
    }).catch(() => {});
  }

  return { page, setPage, parPage, changerParPage, decalage: parPage ? (page - 1) * parPage : 0 };
}

const nombre = (n: number) => n.toLocaleString("fr-FR");

type Props = {
  total: number;
  page: number;
  parPage: number;
  onPage: (page: number) => void;
  onParPage: (parPage: number) => void;
  /** Barre au-dessus de la liste (sinon en dessous ; changer de page y ramène en haut de la liste). */
  haut?: boolean;
};

export function Pagination({ total, page, parPage, onPage, onParPage, haut }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(total / parPage));
  const [saisie, setSaisie] = useState(String(page));

  useEffect(() => setSaisie(String(page)), [page]);
  // Liste raccourcie (recherche, suppression) : la page affichée existe toujours.
  useEffect(() => {
    if (page > pages) onPage(pages);
  }, [page, pages, onPage]);

  if (total <= TAILLES[0]) return null;

  function aller(p: number) {
    const cible = Math.min(pages, Math.max(1, Math.round(p) || 1));
    setSaisie(String(cible));
    if (cible === page) return;
    onPage(cible);
    if (!haut) ref.current?.closest(".panel")?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  const debut = (page - 1) * parPage + 1;
  const fin = Math.min(total, page * parPage);
  return (
    <div ref={ref} className={`pagination ${haut ? "pagination-haut" : "pagination-bas"}`}>
      <span className="small muted pagination-compte">
        {nombre(debut)} à {nombre(fin)} sur {nombre(total)}
      </span>
      {pages > 1 && (
        <nav className="pagination-pages" aria-label="Pages">
          <button className="btn btn-sm" disabled={page <= 1} onClick={() => aller(page - 1)} aria-label="Page précédente">
            ‹ Précédente
          </button>
          {numeros(page, pages).map((p, i) =>
            p === "…" ? (
              <span key={`e${i}`} className="pagination-ellipse">
                …
              </span>
            ) : (
              <button
                key={p}
                className={`btn btn-sm page-num ${p === page ? "active" : ""}`}
                aria-current={p === page ? "page" : undefined}
                aria-label={`Page ${p}`}
                onClick={() => aller(p)}
              >
                {nombre(p)}
              </button>
            ),
          )}
          <button className="btn btn-sm" disabled={page >= pages} onClick={() => aller(page + 1)} aria-label="Page suivante">
            Suivante ›
          </button>
        </nav>
      )}
      <span className="pagination-options small">
        {pages > 1 && (
          <label>
            Page{" "}
            <input
              className="input page-input"
              inputMode="numeric"
              value={saisie}
              onChange={(e) => setSaisie(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && aller(Number(saisie))}
              onBlur={() => aller(Number(saisie))}
              aria-label="Aller à la page"
            />{" "}
            sur {nombre(pages)}
          </label>
        )}
        <label>
          Afficher{" "}
          <select className="input" value={parPage} onChange={(e) => onParPage(Number(e.target.value))} aria-label="Éléments par page">
            {TAILLES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>{" "}
          par page
        </label>
      </span>
    </div>
  );
}
