import type { NextRequest } from "next/server";
import { guard } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/db";
import { LISTES, TAILLES } from "@/lib/pagination";

export const runtime = "nodejs";

/** Nombre d'éléments par page choisi pour chaque liste, gardé d'un démarrage à l'autre. */
function parPage(): Record<string, number> {
  const choix: Record<string, number> = {};
  for (const l of LISTES) {
    const n = Number(getSetting(`par_page.${l}`));
    if ((TAILLES as readonly number[]).includes(n)) choix[l] = n;
  }
  return choix;
}

export async function GET(req: NextRequest) {
  const denied = await guard(req);
  if (denied) return denied;
  return Response.json({ parPage: parPage() });
}

export async function POST(req: NextRequest) {
  const denied = await guard(req);
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { liste?: unknown; parPage?: unknown };
  const liste = String(body.liste ?? "");
  const n = Number(body.parPage);
  if (!(LISTES as readonly string[]).includes(liste) || !(TAILLES as readonly number[]).includes(n)) {
    return Response.json({ error: "Choix inconnu." }, { status: 400 });
  }
  setSetting(`par_page.${liste}`, String(n));
  return Response.json({ parPage: parPage() });
}
