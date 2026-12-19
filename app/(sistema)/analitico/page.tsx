import { redirect } from "next/navigation";
import { PainelAnalitico } from "@/components/analitico/painel-analitico";
import { getDb } from "@/lib/db/connection";
import { getServerSessionUser } from "@/lib/domain/auth";
import { consultarPainel } from "@/lib/domain/painel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function AnaliticoPage() {
  const usuario = await getServerSessionUser();
  if (!usuario) redirect("/login");

  return <PainelAnalitico dados={consultarPainel(getDb())} />;
}
