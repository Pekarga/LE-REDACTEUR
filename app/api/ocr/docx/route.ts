import type { NextRequest } from "next/server";
import { z } from "zod";
import { guard } from "@/lib/auth";
import { texteDocx } from "@/lib/docx";

export const runtime = "nodejs";

const Corps = z.object({ nom: z.string().max(300), texte: z.string().min(1).max(2_000_000) });

/** Nom du document Word : celui du scan, sans son extension. */
function nomFichier(nom: string) {
  const base = nom
    .replace(/\.[^.]+$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "Texte-lu"}.docx`;
}

/** Le texte lu par l'OCR (page OCR), en document Word. */
export async function POST(req: NextRequest) {
  const denied = await guard(req);
  if (denied) return denied;
  const corps = Corps.safeParse(await req.json().catch(() => null));
  if (!corps.success) return Response.json({ error: "Aucun texte à enregistrer." }, { status: 400 });
  const { nom, texte } = corps.data;
  const buffer = await texteDocx(nom.replace(/\.[^.]+$/, "") || "Texte lu", texte);
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nomFichier(nom))}`,
    },
  });
}
