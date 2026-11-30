"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CourrierList, type CourrierLigne } from "@/components/CourrierList";
import { FolderIcon, LetterIcon, SearchIcon } from "@/components/Icons";
import { Pagination, usePagination } from "@/components/Pagination";
import { formatDate } from "@/components/time";
import type { DossierSummary } from "@/lib/types";

type Resultats<T> = { liste: T[]; total: number };
const VIDE = { liste: [], total: 0 };

/** Recherche dans les dossiers imputés (et le texte de leurs pièces) et dans les projets rédigés. */
export default function RecherchePage() {
  const [query, setQuery] = useState("");
  const [dossiers, setDossiers] = useState<Resultats<DossierSummary>>(VIDE);
  const [courriers, setCourriers] = useState<Resultats<CourrierLigne>>(VIDE);
  const pd = usePagination("recherche-dossiers");
  const pc = usePagination("recherche-courriers");
  const q = query.trim();

  useEffect(() => {
    if (!q) return setDossiers(VIDE);
    if (!pd.parPage) return;
    let annule = false;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/dossiers?q=${encodeURIComponent(q)}&limite=${pd.parPage}&decalage=${pd.decalage}`);
      const d = r.ok ? ((await r.json()) as { dossiers: DossierSummary[]; total: number }) : { dossiers: [], total: 0 };
      if (!annule) setDossiers({ liste: d.dossiers, total: d.total });
    }, 250);
    return () => {
      annule = true;
      clearTimeout(t);
    };
  }, [q, pd.parPage, pd.decalage]);

  useEffect(() => {
    if (!q) return setCourriers(VIDE);
    if (!pc.parPage) return;
    let annule = false;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/courriers?q=${encodeURIComponent(q)}&limite=${pc.parPage}&decalage=${pc.decalage}`);
      const c = r.ok ? ((await r.json()) as { courriers: CourrierLigne[]; total: number }) : { courriers: [], total: 0 };
      if (!annule) setCourriers({ liste: c.courriers, total: c.total });
    }, 250);
    return () => {
      annule = true;
      clearTimeout(t);
    };
  }, [q, pc.parPage, pc.decalage]);

  const nombre = (n: number) => n.toLocaleString("fr-FR");
  return (
    <div className="stack">
      <section className="card panel">
        <h2 className="panel-head">
          <SearchIcon size={20} /> Recherche
        </h2>
        <div className="search">
          <SearchIcon />
          <input
            className="input"
            autoFocus
            placeholder="Un nom, un sigle, un numéro de courrier, un objet…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              pd.setPage(1);
              pc.setPage(1);
            }}
            aria-label="Rechercher"
          />
        </div>
        <p className="small muted">La recherche porte sur les dossiers imputés, le texte de leurs pièces et vos projets de courriers.</p>
      </section>

      {q && (
        <>
          <section className="card panel">
            <h2 className="panel-head vert">
              <FolderIcon size={20} /> Dossiers ({nombre(dossiers.total)})
            </h2>
            {dossiers.liste.length === 0 ? (
              <p className="muted small">Aucun dossier.</p>
            ) : (
              <>
                {pd.parPage && (
                  <Pagination haut total={dossiers.total} page={pd.page} parPage={pd.parPage} onPage={pd.setPage} onParPage={pd.changerParPage} />
                )}
                <ul className="note-list">
                  {dossiers.liste.map((d) => (
                    <li key={d.id}>
                      <Link href={`/dossiers/${d.id}`} className="note-item">
                        <span className="kind kind-dossier">
                          <FolderIcon size={18} />
                        </span>
                        <span className="note-item-main">
                          <span className="note-item-title">{d.titre}</span>
                          <span className="note-item-sub">{formatDate(d.createdAt)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {pd.parPage && (
                  <Pagination total={dossiers.total} page={pd.page} parPage={pd.parPage} onPage={pd.setPage} onParPage={pd.changerParPage} />
                )}
              </>
            )}
          </section>
          <section className="card panel">
            <h2 className="panel-head clair">
              <LetterIcon size={18} /> Courriers ({nombre(courriers.total)})
            </h2>
            {courriers.liste.length === 0 ? (
              <p className="muted small">Aucun courrier.</p>
            ) : (
              <>
                {pc.parPage && (
                  <Pagination haut total={courriers.total} page={pc.page} parPage={pc.parPage} onPage={pc.setPage} onParPage={pc.changerParPage} />
                )}
                <CourrierList courriers={courriers.liste} />
                {pc.parPage && (
                  <Pagination total={courriers.total} page={pc.page} parPage={pc.parPage} onPage={pc.setPage} onParPage={pc.changerParPage} />
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
