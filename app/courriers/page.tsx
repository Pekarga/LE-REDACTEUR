"use client";
import { useEffect, useState } from "react";
import { CourrierList, type CourrierLigne } from "@/components/CourrierList";
import { CloseIcon, HistoryIcon, SearchIcon } from "@/components/Icons";
import { Pagination, usePagination } from "@/components/Pagination";

/** Historique : tous les projets de courriers et de notes, du plus récent au plus ancien. */
export default function CourriersPage() {
  const [courriers, setCourriers] = useState<CourrierLigne[] | null>(null);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const pg = usePagination("courriers");
  const { parPage, decalage } = pg;

  useEffect(() => {
    if (!parPage) return;
    let annule = false;
    const t = setTimeout(
      async () => {
        const res = await fetch(`/api/courriers?q=${encodeURIComponent(query)}&limite=${parPage}&decalage=${decalage}`);
        if (!res.ok || annule) return;
        const r = (await res.json()) as { courriers: CourrierLigne[]; total: number };
        setCourriers(r.courriers);
        setTotal(r.total);
      },
      query ? 250 : 0,
    );
    return () => {
      annule = true;
      clearTimeout(t);
    };
  }, [query, parPage, decalage]);

  const chercher = (q: string) => {
    setQuery(q);
    pg.setPage(1);
  };

  return (
    <section className="card panel">
      <h2 className="panel-head">
        <HistoryIcon size={20} /> Mes courriers
        <span className="spacer small">{courriers ? `${total.toLocaleString("fr-FR")} projet${total > 1 ? "s" : ""}` : ""}</span>
      </h2>
      <div className="search">
        <SearchIcon />
        <input
          className="input"
          placeholder="Rechercher un objet, un destinataire, un mot du texte…"
          value={query}
          onChange={(e) => chercher(e.target.value)}
          aria-label="Rechercher dans mes courriers"
        />
        {query && (
          <button className="icon-btn search-close" onClick={() => chercher("")} aria-label="Effacer la recherche">
            <CloseIcon size={16} />
          </button>
        )}
      </div>
      {courriers === null || !parPage ? (
        <p className="muted">Chargement…</p>
      ) : courriers.length === 0 ? (
        <div className="empty">
          <p>{query ? `Aucun courrier ne contient « ${query} ».` : "Aucun projet rédigé pour l'instant. Ouvrez un dossier et cliquez sur Rédiger."}</p>
        </div>
      ) : (
        <>
          <Pagination haut total={total} page={pg.page} parPage={parPage} onPage={pg.setPage} onParPage={pg.changerParPage} />
          <CourrierList courriers={courriers} />
          <Pagination total={total} page={pg.page} parPage={parPage} onPage={pg.setPage} onParPage={pg.changerParPage} />
        </>
      )}
    </section>
  );
}
